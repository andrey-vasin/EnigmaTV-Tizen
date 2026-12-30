"""Assemble the unpersonalized Samsung test widget from pinned Enigma TV inputs."""
from pathlib import Path, PurePosixPath
import hashlib
import io
import json
import os
import subprocess
import tarfile
import zipfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
LG = Path(os.environ.get("ENIGMA_WEBOS", ROOT.parent / "EnigmaTVWebOS")).resolve()
BASE = "5d13bd7cd80805a4aa1f1f4a7aaba13be05d1bd0"
PACKAGE = LG / "builds" / "ru.e2tv.webos_1.1.1_all.ipk"
SHA = "06e529bdd35532befdcd37e51774c9a805157e05e9ad5a5fdf5a36de259d16fb"
TARGET = ROOT / "builds" / "EnigmaTV-Tizen-1.1.1-unsigned.wgt"


def assets():
    data = PACKAGE.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("Expected the unmodified Enigma TV webOS 1.1.1 package")
    offset = 8
    while offset + 60 <= len(data):
        size = int(data[offset + 48:offset + 58])
        name = data[offset:offset + 16].strip().rstrip(b"/")
        offset += 60
        if name == b"data.tar.gz":
            break
        offset += size + size % 2
    else:
        raise ValueError("No payload")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(data[offset:offset + size]), mode="r:gz") as archive:
        for member in archive:
            parts = PurePosixPath(member.name).parts
            if not member.isfile() or parts[:4] != ("usr", "palm", "applications", "ru.e2tv.webos"):
                continue
            name = "/".join(parts[4:])
            if ".." in parts or "\\" in name or ":" in name:
                raise ValueError("Invalid archive path")
            if name.startswith(("skins/", "runtime/")) or name in (
                    "icon.png", "edem0.txt", "edem1.txt", "edem2.txt"):
                files[name] = archive.extractfile(member).read()
    return files


def png(data, icon=False):
    # Tizen 2.3 WebKit on the JU6510 cannot decode the webOS WebP assets.
    scale = ["-vf", "scale=117:117:flags=lanczos"] if icon else []
    return subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "image2pipe", "-c:v", "png" if icon else "webp",
         "-i", "pipe:0", *scale, "-frames:v", "1", "-pix_fmt", "rgba",
         "-f", "image2pipe", "-c:v", "png", "pipe:1"],
        input=data, stdout=subprocess.PIPE, check=True).stdout


def widget():
    files = assets()
    source = {}
    names = ("index.html style.css clock.css clock.js compress.js data.js graphics.js "
             "guide-store.js player.js sources.js stream-info.js webos.js").split()
    args = ["git", "-c", "safe.directory=" + LG.as_posix(), "-C", str(LG), "archive",
            "--format=tar", BASE, "app/large.png", *("app/" + name for name in names)]
    with tarfile.open(fileobj=io.BytesIO(subprocess.check_output(args))) as archive:
        files["icon.png"] = png(archive.extractfile("app/large.png").read(), icon=True)
        for name in names:
            source[name] = archive.extractfile("app/" + name).read().decode("utf-8").replace("\r\n", "\n")
    for path in (ROOT / "app").glob("*.js"):
        source[path.name] = path.read_text(encoding="utf-8-sig")
    for name in list(files):
        if name.endswith(".js"):
            source[name] = files.pop(name).decode("utf-8")
    output = subprocess.run(["node", str(ROOT / "tools/adapt.js")], cwd=ROOT, check=True,
                            input=json.dumps(source, ensure_ascii=False).encode(), stdout=subprocess.PIPE)
    files.update({name: text.encode("utf-8") for name, text in json.loads(output.stdout).items()})
    for name in list(files):
        if name.endswith(".webp"):
            target = name[:-5] + ".png"
            assert target not in files, target
            files[target] = png(files.pop(name))
        elif name.endswith((".xml", ".js", ".html", ".css")):
            files[name] = files[name].replace(b".webp", b".png")
    files["config.xml"] = (ROOT / "app/config.xml").read_bytes()
    manifest = ET.fromstring(files["config.xml"])
    assert manifest.find("{http://tizen.org/ns/widgets}application").get("required_version") == "2.3"
    assert manifest.find("{http://www.w3.org/ns/widgets}content").get("src") in files
    return files


def build():
    files = widget()
    payload = io.BytesIO()
    with zipfile.ZipFile(payload, mode="w") as archive:
        for name in sorted(files):
            item = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            archive.writestr(item, files[name], compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(payload) as check:
        assert len(check.namelist()) == len(files)
        assert all(check.read(name) == data for name, data in files.items())
    TARGET.parent.mkdir(exist_ok=True)
    TARGET.write_bytes(payload.getvalue())
    print(TARGET, len(files), "files;", len(payload.getvalue()), "bytes")
    print("SHA256", hashlib.sha256(payload.getvalue()).hexdigest())


if __name__ == "__main__":
    build()
