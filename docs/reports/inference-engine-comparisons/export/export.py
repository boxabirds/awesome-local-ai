# /// script
# requires-python = ">=3.10"
# dependencies = ["playwright>=1.45"]
# ///
"""Export every illustration as a static SVG, a PNG of its key state, and an MP4 of its animation.

    uv run export/export.py                       # every figure, light theme
    uv run export/export.py --figures lineage,ex-lookup-window --fps 30
    uv run export/export.py --theme dark --no-mp4

How it works: the page is opened from the file system in headless Chrome. Each figure is a
deterministic function of time, so the script sets t, takes a picture, and moves on; ffmpeg
joins the pictures. Nothing is recorded in real time, so the result does not depend on the
speed of the machine.

Needs: uv (which fetches the Playwright package), Google Chrome or a Playwright Chromium
(`uv run --with playwright playwright install chromium`), and ffmpeg on PATH for MP4.
Without ffmpeg the SVG and PNG are still written and the frames are kept.
"""
import argparse, pathlib, shutil, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
PAGE = HERE.parent / "index.html"
HOLD_SECONDS = 1.5      # the last frame is held this long at the end of each film
PNG_SCALE = 2           # device pixels per CSS pixel


def launch(p):
    try:
        return p.chromium.launch(channel="chrome", headless=True)
    except Exception:
        return p.chromium.launch(headless=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--figures", default="", help="comma-separated figure ids; default is all. --list prints them")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--theme", choices=["light", "dark"], default="light")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--out", default=str(HERE / "out"))
    ap.add_argument("--no-mp4", action="store_true")
    ap.add_argument("--keep-frames", action="store_true")
    a = ap.parse_args()
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg and not a.no_mp4:
        print("ffmpeg not found on PATH: writing SVG and PNG only (install ffmpeg for MP4)")
    suffix = "" if a.theme == "light" else ".dark"
    with sync_playwright() as p:
        b = launch(p)
        pg = b.new_page(viewport={"width": 1200, "height": 900}, color_scheme=a.theme, device_scale_factor=PNG_SCALE)
        problems = []
        pg.on("pageerror", lambda e: problems.append(str(e)))
        pg.on("console", lambda m: problems.append(m.text) if m.type == "error" else None)
        pg.goto(PAGE.as_uri())
        pg.wait_for_function("document.documentElement.getAttribute('data-ready') === '1'")
        ids = pg.evaluate("Object.keys(IEC.figures)")
        if a.list:
            print("\n".join(ids)); return 0
        want = [x for x in a.figures.split(",") if x] or ids
        for fid in want:
            if fid not in ids:
                print(f"unknown figure: {fid}"); return 2
            info = pg.evaluate("id => { const f = IEC.figures[id]; return { w: f.w, h: f.h, duration: f.duration, keyT: f.keyT }; }", fid)
            w, h = info["w"], info["h"]
            (out / f"{fid}{suffix}.svg").write_text(pg.evaluate("id => IEC.exportSVG(id)", fid), encoding="utf-8")
            # pin the drawing to the top left at its natural size, so every frame has the same pixels
            pg.evaluate("""([id, w, h]) => { const s = IEC.figures[id].svg; s.dataset.old = s.getAttribute('style') || '';
                s.setAttribute('style', `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:9999;background:var(--surface)`); }""", [fid, w, h])
            clip = {"x": 0, "y": 0, "width": w, "height": h}
            pg.evaluate("([id, t]) => IEC.figures[id].render(t)", [fid, info["keyT"]])
            pg.screenshot(path=str(out / f"{fid}{suffix}.png"), clip=clip)
            made = "svg, png"
            if info["duration"] and not a.no_mp4:
                n = max(2, round(info["duration"] * a.fps))
                frames = pathlib.Path(tempfile.mkdtemp(prefix=f"frames-{fid}-")) if not a.keep_frames else out / f"{fid}{suffix}-frames"
                frames.mkdir(parents=True, exist_ok=True)
                for i in range(n):
                    pg.evaluate("([id, t]) => IEC.figures[id].render(t)", [fid, i / (n - 1)])
                    pg.screenshot(path=str(frames / f"{i:05d}.png"), clip=clip)
                if ffmpeg:
                    mp4 = out / f"{fid}{suffix}.mp4"
                    cmd = [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(a.fps), "-i", str(frames / "%05d.png"),
                           "-vf", f"tpad=stop_mode=clone:stop_duration={HOLD_SECONDS},scale=trunc(iw/2)*2:trunc(ih/2)*2",
                           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", str(mp4)]
                    subprocess.run(cmd, check=True)
                    made += f", mp4 ({n} frames at {a.fps} fps)"
                    if not a.keep_frames:
                        shutil.rmtree(frames, ignore_errors=True)
                else:
                    made += f", frames kept in {frames}"
            pg.evaluate("id => { const s = IEC.figures[id].svg; s.setAttribute('style', s.dataset.old); IEC.figures[id].render(IEC.figures[id].keyT); }", fid)
            print(f"{fid}{suffix}: {made}")
        b.close()
        if problems:
            print("page problems:", problems[:5]); return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
