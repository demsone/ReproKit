# ReproKit Refocus (from Director): removes slight focus blur on this Mac, at full resolution, without redrawing the picture.
#
# Uses Restormer's single-image defocus-deblurring model (Zamir et al., CVPR 2022, MIT licence,
# github.com/swz30/Restormer), trained on real in-focus / out-of-focus pairs. It undoes the blur like a
# learned deconvolution: it cannot invent eyes, faces or patterns. It runs on the Mac's GPU (Metal)
# in overlapping tiles, on 16-bit samples.
#
# usage: python refocus.py WEIGHTS IN.raw OUT.raw WIDTH HEIGHT STRENGTH SCALE
#   IN/OUT: 16-bit little-endian RGB, interleaved. STRENGTH 0..1.5 blends the result with the
#   original. SCALE < 1 works on a smaller copy (for blur wider than the model was trained on) and
#   adds the recovered detail back at full size.
# Prints "progress DONE TOTAL" lines, then "ok".
import sys
import ctypes
import torch
import torch.nn as nn
import torch.nn.functional as F


# ---------------------------------------------------------------- Restormer (architecture)
class BiasFreeLayerNorm(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(dim))

    def forward(self, x):
        sigma = x.var(-1, keepdim=True, unbiased=False)
        return x / torch.sqrt(sigma + 1e-5) * self.weight


class WithBiasLayerNorm(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(dim))
        self.bias = nn.Parameter(torch.zeros(dim))

    def forward(self, x):
        mu = x.mean(-1, keepdim=True)
        sigma = x.var(-1, keepdim=True, unbiased=False)
        return (x - mu) / torch.sqrt(sigma + 1e-5) * self.weight + self.bias


class LayerNorm(nn.Module):
    def __init__(self, dim, kind):
        super().__init__()
        self.body = BiasFreeLayerNorm(dim) if kind == 'BiasFree' else WithBiasLayerNorm(dim)

    def forward(self, x):
        b, c, h, w = x.shape
        y = self.body(x.flatten(2).transpose(1, 2))
        return y.transpose(1, 2).reshape(b, c, h, w)


class FeedForward(nn.Module):
    def __init__(self, dim, factor, bias):
        super().__init__()
        hidden = int(dim * factor)
        self.project_in = nn.Conv2d(dim, hidden * 2, 1, bias=bias)
        self.dwconv = nn.Conv2d(hidden * 2, hidden * 2, 3, 1, 1, groups=hidden * 2, bias=bias)
        self.project_out = nn.Conv2d(hidden, dim, 1, bias=bias)

    def forward(self, x):
        x1, x2 = self.dwconv(self.project_in(x)).chunk(2, dim=1)
        return self.project_out(F.gelu(x1) * x2)


class Attention(nn.Module):
    def __init__(self, dim, heads, bias):
        super().__init__()
        self.heads = heads
        self.temperature = nn.Parameter(torch.ones(heads, 1, 1))
        self.qkv = nn.Conv2d(dim, dim * 3, 1, bias=bias)
        self.qkv_dwconv = nn.Conv2d(dim * 3, dim * 3, 3, 1, 1, groups=dim * 3, bias=bias)
        self.project_out = nn.Conv2d(dim, dim, 1, bias=bias)

    def forward(self, x):
        b, c, h, w = x.shape
        q, k, v = self.qkv_dwconv(self.qkv(x)).chunk(3, dim=1)
        q, k, v = (t.reshape(b, self.heads, c // self.heads, h * w) for t in (q, k, v))
        q = F.normalize(q, dim=-1)
        k = F.normalize(k, dim=-1)
        attn = ((q @ k.transpose(-2, -1)) * self.temperature).softmax(dim=-1)
        return self.project_out((attn @ v).reshape(b, c, h, w))


class TransformerBlock(nn.Module):
    def __init__(self, dim, heads, factor, bias, kind):
        super().__init__()
        self.norm1 = LayerNorm(dim, kind)
        self.attn = Attention(dim, heads, bias)
        self.norm2 = LayerNorm(dim, kind)
        self.ffn = FeedForward(dim, factor, bias)

    def forward(self, x):
        x = x + self.attn(self.norm1(x))
        return x + self.ffn(self.norm2(x))


class OverlapPatchEmbed(nn.Module):
    def __init__(self, in_c, dim, bias=False):
        super().__init__()
        self.proj = nn.Conv2d(in_c, dim, 3, 1, 1, bias=bias)

    def forward(self, x):
        return self.proj(x)


class Downsample(nn.Module):
    def __init__(self, n):
        super().__init__()
        self.body = nn.Sequential(nn.Conv2d(n, n // 2, 3, 1, 1, bias=False), nn.PixelUnshuffle(2))

    def forward(self, x):
        return self.body(x)


class Upsample(nn.Module):
    def __init__(self, n):
        super().__init__()
        self.body = nn.Sequential(nn.Conv2d(n, n * 2, 3, 1, 1, bias=False), nn.PixelShuffle(2))

    def forward(self, x):
        return self.body(x)


class Restormer(nn.Module):
    def __init__(self, dim=48, blocks=(4, 6, 6, 8), refinement=4, heads=(1, 2, 4, 8), factor=2.66, bias=False, kind='WithBias'):
        super().__init__()
        level = lambda d, hd, n: nn.Sequential(*[TransformerBlock(d, hd, factor, bias, kind) for _ in range(n)])
        self.patch_embed = OverlapPatchEmbed(3, dim)
        self.encoder_level1 = level(dim, heads[0], blocks[0])
        self.down1_2 = Downsample(dim)
        self.encoder_level2 = level(dim * 2, heads[1], blocks[1])
        self.down2_3 = Downsample(dim * 2)
        self.encoder_level3 = level(dim * 4, heads[2], blocks[2])
        self.down3_4 = Downsample(dim * 4)
        self.latent = level(dim * 8, heads[3], blocks[3])
        self.up4_3 = Upsample(dim * 8)
        self.reduce_chan_level3 = nn.Conv2d(dim * 8, dim * 4, 1, bias=bias)
        self.decoder_level3 = level(dim * 4, heads[2], blocks[2])
        self.up3_2 = Upsample(dim * 4)
        self.reduce_chan_level2 = nn.Conv2d(dim * 4, dim * 2, 1, bias=bias)
        self.decoder_level2 = level(dim * 2, heads[1], blocks[1])
        self.up2_1 = Upsample(dim * 2)
        self.decoder_level1 = level(dim * 2, heads[0], blocks[0])
        self.refinement = level(dim * 2, heads[0], refinement)
        self.output = nn.Conv2d(dim * 2, 3, 3, 1, 1, bias=bias)

    def forward(self, inp):
        e1 = self.encoder_level1(self.patch_embed(inp))
        e2 = self.encoder_level2(self.down1_2(e1))
        e3 = self.encoder_level3(self.down2_3(e2))
        lat = self.latent(self.down3_4(e3))
        d3 = self.decoder_level3(self.reduce_chan_level3(torch.cat([self.up4_3(lat), e3], 1)))
        d2 = self.decoder_level2(self.reduce_chan_level2(torch.cat([self.up3_2(d3), e2], 1)))
        d1 = self.decoder_level1(torch.cat([self.up2_1(d2), e1], 1))
        return self.output(self.refinement(d1)) + inp


# ---------------------------------------------------------------- tiled run
TILE = 512
OVERLAP = 48


def run_tiled(model, img, device, report):
    """img: 1×3×H×W float on the CPU, 0..1. Returns the same shape."""
    _, _, H, W = img.shape
    step = TILE - OVERLAP
    ys = list(range(0, max(H - TILE, 0) + 1, step)) or [0]
    xs = list(range(0, max(W - TILE, 0) + 1, step)) or [0]
    if ys[-1] + TILE < H: ys.append(max(H - TILE, 0))
    if xs[-1] + TILE < W: xs.append(max(W - TILE, 0))
    out = torch.zeros_like(img)
    weight = torch.zeros(1, 1, H, W)
    # Feathered blend so tile seams cannot show.
    ramp = lambda n: torch.clamp(torch.minimum(torch.arange(n) + 1, torch.arange(n).flip(0) + 1) / OVERLAP, max=1.0)
    total = len(ys) * len(xs)
    done = 0
    for y in ys:
        for x in xs:
            tile = img[:, :, y:y + TILE, x:x + TILE]
            th, tw = tile.shape[-2:]
            ph, pw = (8 - th % 8) % 8, (8 - tw % 8) % 8
            t = F.pad(tile, (0, pw, 0, ph), mode='reflect') if (ph or pw) else tile
            with torch.no_grad():
                r = model(t.to(device)).float().cpu()[:, :, :th, :tw]
            m = (ramp(th)[:, None] * ramp(tw)[None, :])[None, None]
            out[:, :, y:y + th, x:x + tw] += r * m
            weight[:, :, y:y + th, x:x + tw] += m
            done += 1
            report(done, total)
    return out / weight.clamp(min=1e-6)


def main():
    weights, src, dst, W, H, strength, scale = sys.argv[1:8]
    W, H, strength, scale = int(W), int(H), float(strength), float(scale)
    device = torch.device('mps' if torch.backends.mps.is_available() else 'cpu')
    model = Restormer()
    state = torch.load(weights, map_location='cpu', weights_only=True)
    model.load_state_dict(state.get('params', state), strict=True)
    model.eval().to(device)

    raw = open(src, 'rb').read()
    full = torch.frombuffer(bytearray(raw), dtype=torch.int16).to(torch.int32) & 0xFFFF
    full = (full.float() / 65535.0).reshape(H, W, 3).permute(2, 0, 1).unsqueeze(0).contiguous()

    def report(d, t):
        print(f'progress {d} {t}', flush=True)

    if scale < 0.999:
        # Work on a smaller copy, then add only the detail it recovered back onto the full-size picture.
        h, w = max(8, round(H * scale)), max(8, round(W * scale))
        small = F.interpolate(full, size=(h, w), mode='area')
        fixed = run_tiled(model, small, device, report)
        delta = F.interpolate(fixed - small, size=(H, W), mode='bicubic', align_corners=False)
        result = full + delta
    else:
        result = run_tiled(model, full, device, report)

    result = full + strength * (result - full)
    out = (result.clamp(0, 1) * 65535.0 + 0.5).to(torch.int32)
    out = out.squeeze(0).permute(1, 2, 0).reshape(-1)
    out = torch.where(out > 32767, out - 65536, out).to(torch.int16)
    out = out.contiguous()
    open(dst, 'wb').write(ctypes.string_at(out.data_ptr(), out.numel() * 2))
    print('ok', flush=True)


if __name__ == '__main__':
    main()
