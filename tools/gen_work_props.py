"""Holographic panels she works on while Astra does something: a browser, a file browser, an app
window and a music player (made like the engine's holo keyboard and the phone).

    python -I tools/gen_work_props.py assets/props

Each panel lies in the XZ plane, face up (+Y), its top edge at -Z (away from her, as the keyboard's
far row). It is drawn from flat, slightly translucent shapes: no textures, so it stays small. Tap
targets `key.1` … `key.N` are nodes just above the face, each with its own material, so the engine
lights only the one her finger touches. Sizes are metres. X is drawn mirrored: she holds the panel
facing the camera, and it should read the right way round from there.
"""
import json
import os
import struct
import sys

PAD = 0.008  # a fingertip's half thickness: the contact point sits that far above the glass
STEP = 0.0006  # how far each layer sits above the one under it


def mtoon(name, rgba, emissive, blend=True):
    m = {
        "name": name, "doubleSided": True,
        "pbrMetallicRoughness": {"baseColorFactor": rgba, "metallicFactor": 0.0, "roughnessFactor": 1.0},
        "emissiveFactor": emissive,
        "extensions": {
            "KHR_materials_emissive_strength": {"emissiveStrength": 1.0},
            "VRMC_materials_mtoon": {"specVersion": "1.0", "shadeColorFactor": rgba[:3], "shadingToonyFactor": 1.0,
                                     "shadingShiftFactor": 0.0, "giEqualizationFactor": 1.0, "outlineWidthFactor": 0.0,
                                     "rimLightingMixFactor": 0.0, "transparentWithZWrite": False},
        },
    }
    if blend:
        m["alphaMode"] = "BLEND"
    return m


# the palette: a cool hologram, with a warm accent for folders and the music
FRAME = ([0.10, 0.30, 0.55, 0.55], [0.05, 0.18, 0.40])
PANEL = ([0.12, 0.40, 0.75, 0.32], [0.06, 0.22, 0.50])
BAR = ([0.30, 0.65, 1.00, 0.65], [0.15, 0.40, 0.85])
TEXT = ([0.75, 0.90, 1.00, 0.80], [0.40, 0.65, 0.95])
DIM = ([0.55, 0.75, 1.00, 0.45], [0.25, 0.45, 0.80])
LINK = ([0.45, 0.95, 1.00, 0.85], [0.20, 0.70, 0.90])
WARM = ([1.00, 0.80, 0.35, 0.80], [0.85, 0.55, 0.15])
PINK = ([1.00, 0.45, 0.75, 0.80], [0.85, 0.25, 0.55])
KEY = ([0.55, 0.85, 1.00, 0.30], [0.15, 0.40, 0.85])


class Panel:
    def __init__(self, name, w, l):
        self.name, self.w, self.l = name, w, l
        self.buf = bytearray()
        self.accessors, self.views, self.meshes, self.nodes, self.materials = [], [], [], [], []
        self.mat_index = {}
        self.layer = 0
        self.keys = 0

    def _add(self, data, fmt, typ, target=None, minmax=False):
        off = len(self.buf)
        flat = [c for v in data for c in (v if isinstance(v, tuple) else (v,))]
        self.buf.extend(struct.pack("<%d%s" % (len(flat), fmt), *flat))
        while len(self.buf) % 4:
            self.buf.append(0)
        view = {"buffer": 0, "byteOffset": off, "byteLength": len(flat) * struct.calcsize(fmt)}
        if target:
            view["target"] = target
        self.views.append(view)
        acc = {"bufferView": len(self.views) - 1, "componentType": 5126 if fmt == "f" else 5125, "count": len(data), "type": typ}
        if minmax:
            acc["min"] = [min(v[i] for v in data) for i in range(3)]
            acc["max"] = [max(v[i] for v in data) for i in range(3)]
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def _mesh(self, pos, idx, material):
        # she holds it facing the camera, so what is drawn left-to-right here would read mirrored
        pos = [(-x, y, z) for x, y, z in pos]
        p = self._add(pos, "f", "VEC3", 34962, True)
        n = self._add([(0.0, 1.0, 0.0)] * len(pos), "f", "VEC3", 34962)
        i = self._add(idx, "I", "SCALAR", 34963)
        self.meshes.append({"primitives": [{"attributes": {"POSITION": p, "NORMAL": n}, "indices": i, "material": material}]})
        return len(self.meshes) - 1

    def _material(self, look):
        key = json.dumps(look)
        if key not in self.mat_index:
            self.materials.append(mtoon(f"m{len(self.materials)}", *look))
            self.mat_index[key] = len(self.materials) - 1
        return self.mat_index[key]

    def rect(self, x, z, w, l, look, name=None):
        """A flat rectangle, its top-left corner at (x, z) from the panel's top-left, on the next layer."""
        self.layer += 1
        y = self.layer * STEP
        x0, z0 = x - self.w / 2, z - self.l / 2
        pos = [(x0, y, z0), (x0 + w, y, z0), (x0 + w, y, z0 + l), (x0, y, z0 + l)]
        self.nodes.append({"name": name or f"shape{len(self.nodes)}", "mesh": self._mesh(pos, [0, 2, 1, 0, 3, 2], self._material(look))})

    def disc(self, cx, cz, r, look, n=20):
        self.layer += 1
        y = self.layer * STEP
        import math
        pos = [(cx - self.w / 2, y, cz - self.l / 2)] + [
            (cx - self.w / 2 + r * math.cos(2 * math.pi * k / n), y, cz - self.l / 2 + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
        idx = []
        for k in range(n):
            idx += [0, 1 + (k + 1) % n, 1 + k]
        self.nodes.append({"name": f"shape{len(self.nodes)}", "mesh": self._mesh(pos, idx, self._material(look))})

    def key(self, cx, cz, size=0.016):
        """A tap target centred at (cx, cz): its own material, so it alone lights when touched."""
        self.keys += 1
        self.materials.append(mtoon(f"key.{self.keys}", *KEY))
        s = size / 2
        y = -PAD + 0.0003
        pos = [(-s, y, -s), (s, y, -s), (s, y, s), (-s, y, s)]
        top = (self.layer + 2) * STEP
        self.nodes.append({"name": f"key.{self.keys}", "translation": [-(cx - self.w / 2), top + PAD, cz - self.l / 2],
                           "mesh": self._mesh(pos, [0, 2, 1, 0, 3, 2], len(self.materials) - 1)})

    def write(self, out):
        gltf = {
            "asset": {"version": "2.0", "generator": "gen_work_props.py (Anim Studio)"},
            "extensionsUsed": ["KHR_materials_emissive_strength", "VRMC_materials_mtoon"],
            "scene": 0, "scenes": [{"nodes": list(range(len(self.nodes)))}],
            "nodes": self.nodes, "meshes": self.meshes, "materials": self.materials,
            "accessors": self.accessors, "bufferViews": self.views, "buffers": [{"byteLength": len(self.buf)}],
        }
        js = json.dumps(gltf, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        glb = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.buf))
        glb += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(self.buf), 0x004E4942) + bytes(self.buf)
        open(out, "wb").write(glb)
        print(f"{out}: {len(self.nodes)} nodes, {self.keys} keys, {len(glb)} bytes")


def window(p, title_dots=True):
    """The frame every panel shares: a translucent pane with a title bar."""
    p.rect(0, 0, p.w, p.l, FRAME)
    p.rect(0.004, 0.004, p.w - 0.008, p.l - 0.008, PANEL)
    p.rect(0.004, 0.004, p.w - 0.008, 0.022, BAR)
    if title_dots:
        for k, look in enumerate([PINK, WARM, LINK]):
            p.disc(p.w - 0.014 - k * 0.012, 0.015, 0.0035, look)


def browser(out):
    p = Panel("browser", 0.34, 0.24)
    window(p)
    # two tabs in the title bar, the address bar under it
    p.rect(0.010, 0.008, 0.075, 0.016, TEXT)
    p.rect(0.090, 0.008, 0.075, 0.016, DIM)
    p.rect(0.012, 0.032, p.w - 0.024, 0.016, DIM)
    p.rect(0.018, 0.037, 0.12, 0.006, TEXT)
    # the search box and the results: a link line and a grey one under it, an image on the right
    p.rect(0.030, 0.058, 0.20, 0.020, TEXT)
    p.rect(0.036, 0.065, 0.10, 0.006, BAR)
    for r in range(4):
        z = 0.090 + r * 0.034
        p.rect(0.030, z, 0.16 - 0.02 * (r % 2), 0.008, LINK)
        p.rect(0.030, z + 0.013, 0.20, 0.005, DIM)
        p.rect(0.030, z + 0.021, 0.14, 0.005, DIM)
    p.rect(0.250, 0.090, 0.075, 0.090, WARM)
    p.rect(0.255, 0.095, 0.065, 0.055, PINK)
    # where she taps: the search box, the four links, the picture
    p.key(0.130, 0.068)
    for r in range(4):
        p.key(0.080, 0.094 + r * 0.034)
    p.key(0.287, 0.135)
    p.write(out)


def files(out):
    p = Panel("files", 0.32, 0.22)
    window(p)
    # a side list of places, a path bar, and a grid of folders
    p.rect(0.008, 0.030, 0.070, p.l - 0.038, DIM)
    for r in range(5):
        p.rect(0.014, 0.040 + r * 0.030, 0.055, 0.008, TEXT if r == 1 else LINK)
    p.rect(0.085, 0.032, p.w - 0.095, 0.014, DIM)
    cols, rows = 4, 2
    for r in range(rows):
        for c in range(cols):
            x, z = 0.095 + c * 0.055, 0.060 + r * 0.070
            p.rect(x, z, 0.018, 0.006, WARM)          # the folder's tab
            p.rect(x, z + 0.005, 0.042, 0.032, WARM)  # the folder
            p.rect(x + 0.004, z + 0.045, 0.034, 0.005, TEXT)  # its name
    for r in range(rows):
        for c in range(cols):
            p.key(0.116 + c * 0.055, 0.081 + r * 0.070)
    p.key(0.041, 0.074)
    p.write(out)


def app(out):
    p = Panel("app", 0.32, 0.22)
    window(p)
    # a toolbar of buttons, a side bar, cards of content and a big button
    for k in range(5):
        p.rect(0.012 + k * 0.030, 0.032, 0.022, 0.014, LINK if k == 0 else DIM)
    p.rect(0.008, 0.054, 0.060, p.l - 0.062, DIM)
    for r in range(4):
        p.rect(0.014, 0.064 + r * 0.030, 0.048, 0.016, TEXT if r == 0 else BAR)
    for r in range(2):
        for c in range(2):
            x, z = 0.078 + c * 0.115, 0.058 + r * 0.070
            p.rect(x, z, 0.105, 0.060, BAR)
            p.rect(x + 0.006, z + 0.008, 0.060, 0.007, TEXT)
            p.rect(x + 0.006, z + 0.022, 0.090, 0.005, DIM)
            p.rect(x + 0.006, z + 0.032, 0.080, 0.005, DIM)
            p.rect(x + 0.006, z + 0.044, 0.030, 0.010, PINK if (r + c) % 2 else LINK)
    for k in range(3):
        p.key(0.023 + k * 0.030, 0.039)
    for r in range(2):
        for c in range(2):
            p.key(0.099 + c * 0.115, 0.107 + r * 0.070)
    p.write(out)


def music(out):
    p = Panel("music", 0.26, 0.22)
    window(p, title_dots=False)
    # the cover, the title, a progress bar, prev / play / next, and a volume line
    p.rect(0.075, 0.034, 0.110, 0.090, PINK)
    p.rect(0.090, 0.046, 0.080, 0.066, WARM)
    p.disc(0.130, 0.079, 0.020, PINK)
    p.rect(0.060, 0.132, 0.140, 0.008, TEXT)
    p.rect(0.085, 0.145, 0.090, 0.005, DIM)
    p.rect(0.030, 0.160, 0.200, 0.004, DIM)
    p.rect(0.030, 0.160, 0.090, 0.004, LINK)
    p.disc(0.120, 0.162, 0.005, TEXT)
    for k, (x, r) in enumerate([(0.080, 0.010), (0.130, 0.015), (0.180, 0.010)]):
        p.disc(x, 0.190, r, LINK if k == 1 else BAR)
    for x in (0.080, 0.130, 0.180):
        p.key(x, 0.190)
    p.key(0.060, 0.162)
    p.key(0.200, 0.162)
    p.write(out)


def video(out):
    p = Panel("video", 0.34, 0.24)
    window(p)
    # a big picture with a play button, a progress bar with the controls, and a row of suggestions
    p.rect(0.012, 0.030, 0.230, 0.130, BAR)
    p.rect(0.020, 0.038, 0.214, 0.114, PINK)
    p.disc(0.127, 0.095, 0.022, TEXT)
    p.rect(0.012, 0.168, 0.230, 0.004, DIM)
    p.rect(0.012, 0.168, 0.120, 0.004, PINK)
    p.disc(0.132, 0.170, 0.005, TEXT)
    for k in range(3):
        p.disc(0.024 + k * 0.018, 0.186, 0.005, LINK)
    p.rect(0.012, 0.200, 0.160, 0.008, TEXT)
    p.rect(0.012, 0.214, 0.110, 0.005, DIM)
    for r in range(3):
        z = 0.032 + r * 0.068
        p.rect(0.252, z, 0.076, 0.042, WARM if r % 2 else BAR)
        p.rect(0.252, z + 0.047, 0.070, 0.005, TEXT)
        p.rect(0.252, z + 0.056, 0.050, 0.004, DIM)
    # play, the timeline, the controls, the suggestions
    p.key(0.127, 0.095)
    p.key(0.132, 0.170)
    p.key(0.024, 0.186)
    for r in range(3):
        p.key(0.290, 0.053 + r * 0.068)
    p.write(out)


def code(out):
    p = Panel("code", 0.34, 0.24)
    window(p)
    # a file tree, tabs, numbered lines of code in colours, a terminal at the bottom
    p.rect(0.008, 0.030, 0.064, p.l - 0.038, DIM)
    for r in range(6):
        p.rect(0.014 + (0.008 if r % 3 else 0), 0.040 + r * 0.022, 0.044 - (0.008 if r % 3 else 0), 0.006, WARM if r % 3 == 0 else TEXT)
    p.rect(0.078, 0.030, 0.060, 0.012, TEXT)
    p.rect(0.142, 0.030, 0.060, 0.012, DIM)
    import random
    rnd = random.Random(7)
    for r in range(9):
        z = 0.050 + r * 0.013
        p.rect(0.080, z, 0.010, 0.006, DIM)
        x, indent = 0.096 + 0.010 * (r % 3 if r not in (0, 8) else 0), 0
        for _ in range(rnd.randint(2, 4)):
            w = rnd.uniform(0.018, 0.050)
            if x + w > p.w - 0.012:
                break
            p.rect(x, z, w, 0.006, rnd.choice([LINK, PINK, WARM, TEXT]))
            x += w + 0.006
    p.rect(0.078, 0.172, p.w - 0.086, 0.060, FRAME)
    for r in range(3):
        p.rect(0.084, 0.180 + r * 0.016, [0.14, 0.09, 0.18][r], 0.006, LINK if r == 2 else TEXT)
    # the tree, a line, two lines, the terminal
    p.key(0.040, 0.062)
    p.key(0.150, 0.089)
    p.key(0.220, 0.128)
    p.key(0.110, 0.063)
    p.key(0.170, 0.196)
    p.write(out)


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    browser(os.path.join(out, "browser.glb"))
    files(os.path.join(out, "files.glb"))
    app(os.path.join(out, "app.glb"))
    music(os.path.join(out, "music.glb"))
    video(os.path.join(out, "video.glb"))
    code(os.path.join(out, "code.glb"))
