"""Add the permissions Orion needs to the generated Android manifest."""
import pathlib

p = pathlib.Path("src-tauri/gen/android/app/src/main/AndroidManifest.xml")
s = p.read_text()
want = ["INTERNET", "CAMERA", "RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS", "ACCESS_NETWORK_STATE", "ACCESS_WIFI_STATE"]
add = "".join(f'    <uses-permission android:name="android.permission.{n}" />\n' for n in want if f".{n}\"" not in s)
i = s.index("<application")
p.write_text(s[:i] + add + "    " + s[i:])
