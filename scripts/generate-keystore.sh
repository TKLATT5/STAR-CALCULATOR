#!/usr/bin/env bash
# Create the Google Play upload keystore. The file stays in secrets/ and is gitignored.
# Never commit the keystore, the passwords, or the base64 file.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/secrets"
mkdir -p "$OUT_DIR"

KEYSTORE="$OUT_DIR/upload-keystore.jks"
ALIAS="${ANDROID_KEY_ALIAS:-upload}"

if [[ -f "$KEYSTORE" ]]; then
  echo "Refusing to overwrite $KEYSTORE" >&2
  echo "Delete it yourself if you really want a new upload key." >&2
  exit 1
fi

if [[ -z "${ANDROID_KEYSTORE_PASSWORD:-}" || -z "${ANDROID_KEY_PASSWORD:-}" ]]; then
  echo "Set ANDROID_KEYSTORE_PASSWORD and ANDROID_KEY_PASSWORD, then run this script again." >&2
  echo "Example:" >&2
  echo "  ANDROID_KEYSTORE_PASSWORD='…' ANDROID_KEY_PASSWORD='…' npm run keystore" >&2
  exit 1
fi

keytool -genkeypair -v \
  -keystore "$KEYSTORE" \
  -alias "$ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -storepass "$ANDROID_KEYSTORE_PASSWORD" \
  -keypass "$ANDROID_KEY_PASSWORD" \
  -dname "CN=Star Calculator, OU=Android, O=TKLATT5, C=US"

umask 077
cat > "$OUT_DIR/keystore.properties" <<EOF
storeFile=../../secrets/upload-keystore.jks
storePassword=${ANDROID_KEYSTORE_PASSWORD}
keyAlias=${ALIAS}
keyPassword=${ANDROID_KEY_PASSWORD}
EOF

base64 -w 0 "$KEYSTORE" > "$OUT_DIR/upload-keystore.base64.txt"

echo
echo "Upload keystore: $KEYSTORE"
echo "Local Gradle file: $OUT_DIR/keystore.properties"
echo "Base64 for GitHub Actions: $OUT_DIR/upload-keystore.base64.txt"
echo
echo "Repository secrets (Settings → Secrets and variables → Actions):"
echo "  ANDROID_KEYSTORE_BASE64   contents of upload-keystore.base64.txt"
echo "  ANDROID_KEYSTORE_PASSWORD the store password you just set"
echo "  ANDROID_KEY_ALIAS         ${ALIAS}"
echo "  ANDROID_KEY_PASSWORD      the key password you just set"
echo
echo "Back the keystore up somewhere offline. With Play App Signing, Google holds"
echo "the app signing key and this file is only the upload key — but you still need"
echo "it to ship updates until you reset the upload key in Play Console."
echo "These files are gitignored. Do not commit them."
