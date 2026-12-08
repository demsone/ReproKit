# ReproKit local upscale: Real-ESRGAN (Wang et al., 2021, BSD-3-Clause, github.com/xinntao/Real-ESRGAN)
# on this Mac, free, at full resolution. It adds real 2× or 4× detail; like any AI upscaler it
# invents some fine texture. Runs on the Mac's GPU (Metal) in tiles, on 16-bit samples, and writes
# the result band by band so a large photo does not need the whole output in memory.
#
# usage: python upscale.py WEIGHTS IN.raw OUT.raw WIDTH HEIGHT SCALE [GRAIN]
#   IN: 16-bit little-endian RGB, interleaved, WIDTH×HEIGHT. OUT: the same at SCALE× (2 or 4).
#   GRAIN 0..1 blends back a plain bicubic enlargement, which keeps the original's grain and texture
#   (Real-ESRGAN on its own cleans grain away).
# Prints "progress DONE TOTAL" lines, then "ok".
import sys
import ctypes
import torch
import torch.nn as nn
import torch.nn.functional as F


# ---------------------------------------------------------------- RRDBNet (Real-ESRGAN's generator)
class ResidualDenseBlock(nn.Module):
    def __init__(self, nf=64, gc=32):
        super().__init__()
        self.conv1 = nn.Conv2d(nf, gc, 3, 1, 1)
        self.conv2 = nn.Conv2d(nf + gc, gc, 3, 1, 1)
        self.conv3 = nn.Conv2d(nf + 2 * gc, gc, 3, 1, 1)
        self.conv4 = nn.Conv2d(nf + 3 * gc, gc, 3, 1, 1)
        self.conv5 = nn.Conv2d(nf + 4 * gc, nf, 3, 1, 1)
        self.lrelu = nn.LeakyReLU(0.2, inplace=True)

    def forward(self, x):
        x1 = self.lrelu(self.conv1(x))
        x2 = self.lrelu(self.conv2(torch.cat((x, x1), 1)))
        x3 = self.lrelu(self.conv3(torch.cat((x, x1, x2), 1)))
        x4 = self.lrelu(self.conv4(torch.cat((x, x1, x2, x3), 1)))
        x5 = self.conv5(torch.cat((x, x1, x2, x3, x4), 1))
        return x5 * 0.2 + x


class RRDB(nn.Module):
    def __init__(self, nf, gc=32):
        super().__init__()
        self.rdb1 = ResidualDenseBlock(nf, gc)
        self.rdb2 = ResidualDenseBlock(nf, gc)
        self.rdb3 = ResidualDenseBlock(nf, gc)

    def forward(self, x):
        return self.rdb3(self.rdb2(self.rdb1(x))) * 0.2 + x


class RRDBNet(nn.Module):
    def __init__(self, scale=4, nf=64, nb=23, gc=32):
        super().__init__()
        self.scale = scale
        cin = 3 * (4 if scale == 2 else 1)
        self.conv_first = nn.Conv2d(cin, nf, 3, 1, 1)
        self.body = nn.Sequential(*[RRDB(nf, gc) for _ in range(nb)])
        self.conv_body = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_up1 = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_up2 = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_hr = nn.Conv2d(nf, nf, 3, 1, 1)
        self.conv_last = nn.Conv2d(nf, 3, 3, 1, 1)
        self.lrelu = nn.LeakyReLU(0.2, inplace=True)

    def forward(self, x):
        feat = F.pixel_unshuffle(x, 2) if self.scale == 2 else x
        feat = self.conv_first(feat)
        feat = feat + self.conv_body(self.body(feat))
        feat = self.lrelu(self.conv_up1(F.interpolate(feat, scale_factor=2, mode='nearest')))
        feat = self.lrelu(self.conv_up2(F.interpolate(feat, scale_factor=2, mode='nearest')))
        return self.conv_last(self.lrelu(self.conv_hr(feat)))


# ---------------------------------------------------------------- tiled run, written band by band
TILE = 384   # input pixels per tile side
PAD = 16     # context around each tile, cropped off the result so seams cannot show


def main():
    weights, src, dst, W, H, scale = sys.argv[1:7]
    W, H, s = int(W), int(H), int(scale)
    grain = min(1.0, max(0.0, float(sys.argv[7]))) if len(sys.argv) > 7 else 0.0
    device = torch.device('mps' if torch.backends.mps.is_available() else 'cpu')
    model = RRDBNet(scale=s)
    state = torch.load(weights, map_location='cpu', weights_only=True)
    model.load_state_dict(state.get('params_ema', state.get('params', state)), strict=True)
    model.eval().to(device)

    raw = open(src, 'rb').read()
    full = torch.frombuffer(bytearray(raw), dtype=torch.int16).to(torch.int32) & 0xFFFF
    full = (full.float() / 65535.0).reshape(H, W, 3).permute(2, 0, 1).unsqueeze(0).contiguous()
    del raw

    ys = list(range(0, H, TILE))
    xs = list(range(0, W, TILE))
    total = len(ys) * len(xs)
    done = 0
    with open(dst, 'wb') as out:
        for ty in ys:
            th = min(TILE, H - ty)
            band = torch.empty(3, th * s, W * s)
            for tx in xs:
                tw = min(TILE, W - tx)
                y0, y1 = max(ty - PAD, 0), min(ty + th + PAD, H)
                x0, x1 = max(tx - PAD, 0), min(tx + tw + PAD, W)
                tile = full[:, :, y0:y1, x0:x1]
                ih, iw = tile.shape[-2:]
                ph, pw = ih % 2, iw % 2  # the 2× model needs even sides
                if ph or pw:
                    tile = F.pad(tile, (0, pw, 0, ph), mode='replicate')
                with torch.no_grad():
                    r = model(tile.to(device)).float().cpu()
                if grain > 0:
                    plain = F.interpolate(tile, scale_factor=s, mode='bicubic', align_corners=False)
                    r = r + grain * (plain - r)
                oy, ox = (ty - y0) * s, (tx - x0) * s
                band[:, :, tx * s:(tx + tw) * s] = r[0, :, oy:oy + th * s, ox:ox + tw * s]
                done += 1
                print(f'progress {done} {total}', flush=True)
            q = (band.clamp(0, 1) * 65535.0 + 0.5).to(torch.int32).permute(1, 2, 0).reshape(-1)
            q = torch.where(q > 32767, q - 65536, q).to(torch.int16).contiguous()
            out.write(ctypes.string_at(q.data_ptr(), q.numel() * 2))
            del band, q
    print('ok', flush=True)


if __name__ == '__main__':
    main()
