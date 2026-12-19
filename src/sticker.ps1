# Anim Studio: one sticker of the avatar with a transparent background.
# The avatar's window is shot twice in a few frames: once over a black sheet, once over a white one put
# right behind it. Where she is, both shots agree; where she isn't, they differ by exactly the sheet —
# so every pixel's transparency (soft hair edges too) comes out of the difference. Nothing else is shot.
# One process for a whole set: the code is compiled once, then each line on stdin is one shot, taken at
# once — a pose lasts a second or two, and starting PowerShell anew each time came too late for it.
# stdin, one line per sticker (tab-separated): <png path>\t<full|waist|face>\t<caption>\t<mark>
# prints "ready" once, then per line: ok|<w>|<h>|<stillness>  or  none (no avatar)  or  err|<why>
# ST_PID (tests) — another process's window instead of the avatar's; ST_SIZE — the side, 512 for Telegram
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class SK {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int cb; public R m; public R w; public uint f; }
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  public static bool Topmost(IntPtr h) { return (GetWindowLong(h, -20) & 0x8) != 0; }
  // the screen without the taskbar, around her window
  public static Rectangle Work(IntPtr h) { var mi = new MI(); mi.cb = Marshal.SizeOf(mi); GetMonitorInfo(MonitorFromWindow(h, 2), ref mi); return Rectangle.FromLTRB(mi.w.L, mi.w.T, mi.w.Ri, mi.w.B); }
  public static IntPtr Find(uint pid) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) { R r; GetWindowRect(h, out r); long a = (long)(r.Ri - r.L) * (r.B - r.T); if (a > area) { area = a; best = h; } }
      return true; }, IntPtr.Zero);
    return best;
  }
  public static Bitmap Shot(Rectangle r) {
    var b = new Bitmap(r.Width, r.Height, PixelFormat.Format24bppRgb);
    using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.X, r.Y, 0, 0, r.Size);
    return b;
  }
  // black and white shots → straight-alpha ARGB; how much two black shots differ says if she moved meanwhile
  public static Bitmap Matte(Bitmap k, Bitmap w) {
    int W = k.Width, H = k.Height;
    var o = new Bitmap(W, H, PixelFormat.Format32bppArgb);
    var rk = k.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    var rw = w.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    var ro = o.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    byte[] bk = new byte[rk.Stride * H], bw = new byte[rw.Stride * H], bo = new byte[ro.Stride * H];
    Marshal.Copy(rk.Scan0, bk, 0, bk.Length); Marshal.Copy(rw.Scan0, bw, 0, bw.Length);
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      int i = y * rk.Stride + x * 3, j = y * ro.Stride + x * 4;
      double d = ((bw[i] - bk[i]) + (bw[i + 1] - bk[i + 1]) + (bw[i + 2] - bk[i + 2])) / 3.0;
      double a = 1.0 - d / 255.0; if (a < 0.02) a = 0; if (a > 0.98) a = 1;
      if (a <= 0) { bo[j] = bo[j + 1] = bo[j + 2] = bo[j + 3] = 0; continue; }
      for (int c = 0; c < 3; c++) bo[j + c] = (byte)Math.Max(0, Math.Min(255, bk[i + c] / a));
      bo[j + 3] = (byte)Math.Round(a * 255);
    }
    Marshal.Copy(bo, 0, ro.Scan0, bo.Length);
    k.UnlockBits(rk); w.UnlockBits(rw); o.UnlockBits(ro);
    return o;
  }
  public static double Diff(Bitmap a, Bitmap b) {
    long s = 0, n = 0;
    for (int y = 0; y < a.Height; y += 4) for (int x = 0; x < a.Width; x += 4) { var p = a.GetPixel(x, y); var q = b.GetPixel(x, y); s += Math.Abs(p.R - q.R) + Math.Abs(p.G - q.G) + Math.Abs(p.B - q.B); n++; }
    return n > 0 ? (double)s / n : 0;
  }
  // the box where she is (alpha above a little)
  public static Rectangle Box(Bitmap o) {
    int x0 = o.Width, y0 = o.Height, x1 = -1, y1 = -1;
    var r = o.LockBits(new Rectangle(0, 0, o.Width, o.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    byte[] b = new byte[r.Stride * o.Height]; Marshal.Copy(r.Scan0, b, 0, b.Length); o.UnlockBits(r);
    for (int y = 0; y < o.Height; y++) for (int x = 0; x < o.Width; x++) if (b[y * r.Stride + x * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? Rectangle.Empty : Rectangle.FromLTRB(x0, y0, x1 + 1, y1 + 1);
  }
}
'@
[SK]::SetThreadDpiAwarenessContext([IntPtr]-4) | Out-Null
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$size = [int]$env:ST_SIZE; if ($size -le 0) { $size = 512 }
# the sheet: made once, hidden between shots
$f = New-Object Windows.Forms.Form -Property @{ FormBorderStyle = 'None'; ShowInTaskbar = $false; StartPosition = 'Manual'; TopMost = $true; BackColor = [Drawing.Color]::Black; Size = '1,1' }
function Sheet($color) { $f.BackColor = $color; $f.Refresh(); [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 35 }

function Shoot($outPath, $crop, $text, $wm) {
  $e = if ($env:ST_PID) { Get-Process -Id ([int]$env:ST_PID) -ErrorAction SilentlyContinue } else { Get-Process astra-avatar-engine -ErrorAction SilentlyContinue | Select-Object -First 1 }
  if (-not $e) { return 'none' }
  $h = [SK]::Find([uint32]$e.Id)
  if ($h -eq [IntPtr]::Zero) { return 'none' }
  $r = New-Object SK+R; [SK]::GetWindowRect($h, [ref]$r) | Out-Null
  $rect = [Drawing.Rectangle]::FromLTRB($r.L, $r.T, $r.Ri, $r.B)
  # the taskbar is above everything: what lies under it is not shot
  $rect.Intersect([SK]::Work($h))
  if ($rect.Width -lt 8 -or $rect.Height -lt 8) { return 'err|empty' }
  # other windows must not come between her and the sheet: for the shot she is above all, then back
  $wasTop = [SK]::Topmost($h)
  if (-not $wasTop) { [SK]::SetWindowPos($h, [IntPtr]-1, 0, 0, 0, 0, 0x13) | Out-Null }
  $f.Bounds = $rect
  if (-not $f.Visible) { $f.Show() }
  # the sheet right behind her window: above everything else, below her
  [SK]::SetWindowPos($f.Handle, $h, $rect.X, $rect.Y, $rect.Width, $rect.Height, 0x0010) | Out-Null
  $best = $null; $bestDiff = 1e9
  try {
    for ($try = 0; $try -lt 3; $try++) {
      Sheet ([Drawing.Color]::Black); $k1 = [SK]::Shot($rect)
      Sheet ([Drawing.Color]::White); $w = [SK]::Shot($rect)
      Sheet ([Drawing.Color]::Black); $k2 = [SK]::Shot($rect)
      $d = [SK]::Diff($k1, $k2)       # she breathes and sways: the stiller pair of shots wins
      if ($d -lt $bestDiff) { if ($best) { $best[0].Dispose(); $best[1].Dispose() }; $best = @($k1, $w); $bestDiff = $d } else { $k1.Dispose(); $w.Dispose() }
      $k2.Dispose()
      if ($d -lt 2) { break }
    }
  } finally {
    $f.Hide()
    if (-not $wasTop) { [SK]::SetWindowPos($h, [IntPtr]-2, 0, 0, 0, 0, 0x13) | Out-Null }
  }
  $m = [SK]::Matte($best[0], $best[1]); $best[0].Dispose(); $best[1].Dispose()
  $box = [SK]::Box($m)
  if ($box.IsEmpty) { return 'err|empty' }
  # framing: the whole figure, to the waist, or the face (top part of the figure)
  if ($crop -eq 'waist') { $box.Height = [int]($box.Height * 0.55) } elseif ($crop -eq 'face') { $hh = [int]($box.Height * 0.3); $cx = $box.X + $box.Width / 2; $box = [Drawing.Rectangle]::new([int]($cx - $hh * 0.6), $box.Y, [int]($hh * 1.2), $hh) }
  $box.Intersect([Drawing.Rectangle]::new(0, 0, $m.Width, $m.Height))
  if ($env:ST_DEBUG) { [Console]::Error.WriteLine("box $($box.X),$($box.Y),$($box.Width)x$($box.Height) of $($m.Width)x$($m.Height)") }
  $textH = if ($text) { [int]($size * 0.17) } else { 0 }
  $scale = [Math]::Min(($size - 8) / $box.Width, ($size - 8 - $textH) / $box.Height)
  $tw = [int]($box.Width * $scale); $th = [int]($box.Height * $scale)
  $cw = $size; $ch = $size
  $out = New-Object Drawing.Bitmap $cw, $ch, ([Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [Drawing.Graphics]::FromImage($out)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'; $g.CompositingQuality = 'HighQuality'
  $g.Clear([Drawing.Color]::Transparent)
  $g.DrawImage($m, [Drawing.Rectangle]::new([int](($cw - $tw) / 2), [int]($ch - $textH - $th - 4), $tw, $th), $box, 'Pixel')
  if ($text) {
    # a caption with a thick outline, like stickers usually have
    $path = New-Object Drawing.Drawing2D.GraphicsPath
    $fs = [single]($textH * 0.62)
    $fam = New-Object Drawing.FontFamily 'Segoe UI'
    $sf = New-Object Drawing.StringFormat; $sf.Alignment = 'Center'; $sf.LineAlignment = 'Center'
    $path.AddString($text, $fam, [int][Drawing.FontStyle]::Bold, $fs * 1.33, [Drawing.RectangleF]::new(0, $ch - $textH - 2, $cw, $textH), $sf)
    $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(255, 30, 30, 40)), ([single]($textH * 0.16)); $pen.LineJoin = 'Round'
    $g.DrawPath($pen, $path); $g.FillPath([Drawing.Brushes]::White, $path)
  }
  # a tiny, faint signature in the corner: made with the plugin
  if ($wm) {
    $wf = New-Object Drawing.Font 'Segoe UI', ([single]($size * 0.021)), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
    $sz = $g.MeasureString($wm, $wf)
    $x = $cw - $sz.Width - $size * 0.008; $y = $ch - $sz.Height - $size * 0.004
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $g.DrawString($wm, $wf, (New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(40, 0, 0, 0))), [single]($x + 1), [single]($y + 1))
    $g.DrawString($wm, $wf, (New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(70, 255, 255, 255))), [single]$x, [single]$y)
  }
  $g.Dispose(); $m.Dispose()
  $out.Save($outPath, [Drawing.Imaging.ImageFormat]::Png); $out.Dispose()
  return "ok|$cw|$ch|$([Math]::Round($bestDiff, 1))"
}

[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if (-not $line.Trim()) { continue }
  $p = $line.Split("`t")
  try { $res = Shoot $p[0] $p[1] $p[2] $p[3] } catch { $res = "err|$($_.Exception.Message)" }
  [Console]::Out.WriteLine($res); [Console]::Out.Flush()
}
$f.Close()
