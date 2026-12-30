"""Check the real bytes of the widget, no real provider or network required."""
from pathlib import Path
import tempfile
import zipfile
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).absolute().parents[1]
with tempfile.TemporaryDirectory(prefix="tizen-enigma-") as tmp:
    with zipfile.ZipFile(ROOT / "builds/EnigmaTV-Tizen-1.1.1-unsigned.wgt") as package:
        names = package.namelist()
        assert "config.xml" in names and "author-signature.xml" not in names
        assert not any(name.endswith(".webp") for name in names)
        assert package.read("icon.png")[16:24] == (117).to_bytes(4, "big") * 2
        for name in ("runtime/logo.png", "runtime/title.png", "skins/Crystal/background.png"):
            assert package.read(name).startswith(b"\x89PNG\r\n\x1a\n")
        for name in names:
            if name.endswith((".xml", ".js", ".html", ".css")):
                assert b".webp" not in package.read(name), name
        assert not any(name.endswith((".key", ".p12", ".pem", ".m3u8")) for name in names)
        assert not any("service/" in name or "appinfo.json" in name for name in names)
        config = ET.fromstring(package.read("config.xml"))
        ns = "{http://tizen.org/ns/widgets}"
        assert config.find(ns + "profile").get("name") == "tv-samsung"
        perms = set(x.get("name") for x in config.findall(ns + "privilege"))
        assert perms == {"http://tizen.org/privilege/tv.inputdevice", "http://tizen.org/privilege/internet"}
        assert "script-src 'self' file:" in config.find(ns + "content-security-policy").text
        package.extractall(tmp)
    subprocess.run(["node", str(ROOT / "tests/widget.test.js")], cwd=tmp, check=True)
