from pathlib import Path
import json
import re
import shutil


ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "interface" / "android"
APP_VERSION = json.loads((ROOT / "interface" / "package.json").read_text())["version"]
TEMPLATE = ROOT / "interface" / "android-template" / "app" / "src" / "main" / "java" / "com" / "vokyvo" / "jarvis"
TEMPLATE_RES = ROOT / "interface" / "android-template" / "app" / "src" / "main" / "res"


def replace_once(text: str, old: str, new: str, file: Path) -> str:
    if old not in text:
        raise SystemExit(f"Android template changed; cannot update {file.relative_to(ROOT)}")
    return text.replace(old, new, 1)


def configure_manifest() -> None:
    manifest = ANDROID / "app" / "src" / "main" / "AndroidManifest.xml"
    text = manifest.read_text()
    text = text.replace(
        'android:allowBackup="true"',
        'android:allowBackup="false"\n        android:usesCleartextTraffic="true"',
        1,
    )
    permissions = [
        '    <uses-permission android:name="android.permission.RECORD_AUDIO" />',
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />',
        '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    ]
    for permission in permissions:
        name = permission.split('"')[1]
        if f'android:name="{name}"' not in text:
            text = text.replace("    <application", f"{permission}\n\n    <application", 1)

    service = """
        <service
            android:name=".JarvisWakeWordService"
            android:exported="false"
            android:foregroundServiceType="microphone"
            android:stopWithTask="false" />
"""
    if "android:name=\".JarvisWakeWordService\"" not in text:
        text = text.replace("    </application>", f"{service}    </application>", 1)
    if "android:name=\".JarvisWakeWordService\"" not in text:
        raise SystemExit("Failed to register the Jarvis microphone service.")
    manifest.write_text(text)


def configure_gradle() -> None:
    gradle = ANDROID / "app" / "build.gradle"
    text = gradle.read_text()
    if "com.alphacephei:vosk-android" not in text:
        text = replace_once(
            text,
            "dependencies {\n",
            "dependencies {\n"
            "    implementation 'net.java.dev.jna:jna:5.18.1@aar'\n"
            "    implementation 'com.alphacephei:vosk-android:0.3.75@aar'\n",
            gradle,
        )
    version_parts = APP_VERSION.split(".")
    if len(version_parts) != 3 or not all(part.isdigit() for part in version_parts):
        raise SystemExit(f"Unsupported app version for Android: {APP_VERSION}")
    major, minor, patch = (int(part) for part in version_parts)
    version_code = major * 10000 + minor * 100 + patch
    text, code_matches = re.subn(
        r"(?m)^(\s*versionCode\s+)\d+\s*$",
        rf"\g<1>{version_code}",
        text,
        count=1,
    )
    text, name_matches = re.subn(
        r'(?m)^(\s*versionName\s+")[^"]+("\s*)$',
        rf"\g<1>{APP_VERSION}\2",
        text,
        count=1,
    )
    if not code_matches and f"versionCode {version_code}" not in text:
        raise SystemExit("Could not set the Android version code.")
    if not name_matches and f'versionName "{APP_VERSION}"' not in text:
        raise SystemExit("Could not set the Android version name.")
    gradle.write_text(text)


def configure_activity() -> None:
    activity = ANDROID / "app" / "src" / "main" / "java" / "com" / "vokyvo" / "jarvis" / "MainActivity.java"
    text = activity.read_text()
    if "import com.vokyvo.jarvis.JarvisVoicePlugin;" not in text:
        text = replace_once(
            text,
            "import com.getcapacitor.BridgeActivity;",
            "import com.getcapacitor.BridgeActivity;\nimport com.vokyvo.jarvis.JarvisVoicePlugin;",
            activity,
        )
    if "registerPlugin(JarvisVoicePlugin.class);" not in text:
        text = replace_once(
            text,
            "        super.onCreate(savedInstanceState);",
            "        registerPlugin(JarvisVoicePlugin.class);\n        super.onCreate(savedInstanceState);",
            activity,
        )
    activity.write_text(text)


def configure_branding() -> None:
    resources = ANDROID / "app" / "src" / "main" / "res"
    for source in TEMPLATE_RES.rglob("*"):
        if source.is_file():
            destination = resources / source.relative_to(TEMPLATE_RES)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)

    styles = resources / "values" / "styles.xml"
    text = styles.read_text()
    text = text.replace("@drawable/splash", "@drawable/jarvis_splash")
    if "name=\"windowSplashScreenAnimatedIcon\"" not in text:
        text = replace_once(
            text,
            '<item name="android:background">@drawable/jarvis_splash</item>',
            '<item name="android:background">@drawable/jarvis_splash</item>\n'
            '        <item name="windowSplashScreenBackground">@color/jarvis_brand_background</item>\n'
            '        <item name="windowSplashScreenAnimatedIcon">@drawable/jarvis_icon_foreground</item>',
            styles,
        )
    styles.write_text(text)


def main() -> None:
    if not ANDROID.is_dir():
        raise SystemExit("Generate the Capacitor Android project before configuring it.")
    target_package = ANDROID / "app" / "src" / "main" / "java" / "com" / "vokyvo" / "jarvis"
    target_package.mkdir(parents=True, exist_ok=True)
    for source in TEMPLATE.glob("*.java"):
        shutil.copy2(source, target_package / source.name)
    if not list(TEMPLATE.glob("*.java")):
        raise SystemExit("Android voice plugin sources are missing.")
    configure_manifest()
    configure_gradle()
    configure_activity()
    configure_branding()


if __name__ == "__main__":
    main()
