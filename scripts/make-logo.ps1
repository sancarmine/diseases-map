# Makes app/longarmmonkey.png (the Long Arm Monkey logo shown in the 기술문의 dialog) from
# assets/longarmmonkey-logo.webp: trims the empty margin, scales it down, and stores the ink as black
# with alpha so the logo sits on any background. Uses Windows' own image codecs (WIC) through WPF,
# so nothing needs to be installed.
# Usage: powershell -ExecutionPolicy Bypass -File scripts/make-logo.ps1 [-Size 320]
param([int]$Size = 320)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, WindowsBase
Add-Type -ReferencedAssemblies PresentationCore, WindowsBase, System.Xaml -TypeDefinition @'
using System;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

public static class LogoMaker
{
    // Ink amount 0..255 of each pixel: the image is put on white first (the source may be transparent).
    static byte[] Ink(BitmapSource src, out int w, out int h)
    {
        var bgra = new FormatConvertedBitmap(src, PixelFormats.Bgra32, null, 0);
        w = bgra.PixelWidth; h = bgra.PixelHeight;
        var px = new byte[w * h * 4];
        bgra.CopyPixels(px, w * 4, 0);
        var ink = new byte[w * h];
        for (int i = 0; i < ink.Length; i++)
        {
            int b = px[i * 4], g = px[i * 4 + 1], r = px[i * 4 + 2], a = px[i * 4 + 3];
            int lum = (r * 299 + g * 587 + b * 114) / 1000;
            ink[i] = (byte)((255 - lum) * a / 255);
        }
        return ink;
    }

    public static string Make(string srcPath, string outPath, int size)
    {
        BitmapSource src;
        using (var fs = File.OpenRead(srcPath))
            src = BitmapDecoder.Create(fs, BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
        int w, h;
        var ink = Ink(src, out w, out h);

        // bounding box of the ink, plus a little padding
        int x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (ink[y * w + x] > 96) { x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
        int pad = 8;
        x0 = Math.Max(0, x0 - pad); y0 = Math.Max(0, y0 - pad); x1 = Math.Min(w - 1, x1 + pad); y1 = Math.Min(h - 1, y1 + pad);

        // ink as a gray image (white paper, black ink) -> crop -> scale (WIC's high-quality scaler)
        var gray = new byte[w * h];
        for (int i = 0; i < gray.Length; i++) gray[i] = (byte)(255 - ink[i]);
        BitmapSource g8 = BitmapSource.Create(w, h, 96, 96, PixelFormats.Gray8, null, gray, w);
        var crop = new CroppedBitmap(g8, new Int32Rect(x0, y0, x1 - x0 + 1, y1 - y0 + 1));
        double k = (double)size / Math.Max(crop.PixelWidth, crop.PixelHeight);
        var scaled = new TransformedBitmap(crop, new ScaleTransform(k, k));
        int sw = scaled.PixelWidth, sh = scaled.PixelHeight;
        var sg = new byte[sw * sh];
        new FormatConvertedBitmap(scaled, PixelFormats.Gray8, null, 0).CopyPixels(sg, sw, 0);

        // black with alpha = ink (faint paper noise dropped, edges kept soft)
        var outPx = new byte[sw * sh * 4];
        for (int i = 0; i < sg.Length; i++)
        {
            int a = (255 - sg[i] - 12) * 255 / 220;
            outPx[i * 4 + 3] = (byte)Math.Max(0, Math.Min(255, a));
        }
        var bmp = BitmapSource.Create(sw, sh, 96, 96, PixelFormats.Bgra32, null, outPx, sw * 4);
        var enc = new PngBitmapEncoder();
        enc.Frames.Add(BitmapFrame.Create(bmp));
        using (var os = File.Create(outPath)) enc.Save(os);
        return string.Format("{0}x{1}, {2:0.0} KB", sw, sh, new FileInfo(outPath).Length / 1024.0);
    }
}
'@
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'app\longarmmonkey.png'
"Wrote $out ($([LogoMaker]::Make((Join-Path $root 'assets\longarmmonkey-logo.webp'), $out, $Size)))"
