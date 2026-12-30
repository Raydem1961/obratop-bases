#!/bin/bash
# Gera build/financas-voz.apk assinado, só com as ferramentas oficiais do Android (sem Gradle).
# Precisa de: ANDROID_HOME (platforms;android-36 e build-tools;36.0.0), FINANCAS_CHAVE (.jks) e FINANCAS_SENHA.
set -euo pipefail
cd "$(dirname "$0")"
VERSAO=16; NOME=2.5   # aumente os dois a cada atualização
: "${ANDROID_HOME:?}" "${FINANCAS_CHAVE:?}" "${FINANCAS_SENHA:?}"
export FINANCAS_SENHA
F="$ANDROID_HOME/build-tools/36.0.0"; P="$ANDROID_HOME/platforms/android-36/android.jar"; M=app/src/main; B=build
rm -rf "$B"; mkdir -p "$B/classes" "$B/dex"
"$F/aapt2" compile --dir $M/res -o $B/res.zip
"$F/aapt2" link -o $B/base.apk -I "$P" --manifest $M/AndroidManifest.xml -A $M/assets --java $B/gen \
  --min-sdk-version 29 --target-sdk-version 36 --version-code $VERSAO --version-name $NOME $B/res.zip
javac -encoding UTF-8 --release 17 -Xlint:all,-deprecation,-options -cp "$P" -d $B/classes $(find $M/java $B/gen -name '*.java')
"$F/d8" --release --min-api 29 --lib "$P" --output $B/dex $(find $B/classes -name '*.class')
(cd $B/dex && zip -q ../base.apk classes.dex)
"$F/zipalign" -f -P 16 4 $B/base.apk $B/alinhado.apk
"$F/apksigner" sign --ks "$FINANCAS_CHAVE" --ks-key-alias financas --ks-pass env:FINANCAS_SENHA --out $B/financas-voz.apk $B/alinhado.apk
"$F/apksigner" verify $B/financas-voz.apk
echo "Pronto: $B/financas-voz.apk"

# Pacote para a Google Play (.aab), só quando BUNDLETOOL aponta para o bundletool.jar.
[ -n "${BUNDLETOOL:-}" ] || exit 0
"$F/aapt2" link --proto-format -o $B/proto.apk -I "$P" --manifest $M/AndroidManifest.xml -A $M/assets \
  --min-sdk-version 29 --target-sdk-version 36 --version-code $VERSAO --version-name $NOME $B/res.zip
mkdir -p $B/base && (cd $B/base && unzip -q ../proto.apk && mkdir manifest dex && mv AndroidManifest.xml manifest/ && cp ../dex/classes.dex dex/ && zip -qr ../base.zip .)
java -jar "$BUNDLETOOL" build-bundle --modules=$B/base.zip --output=$B/financas-voz.aab
jarsigner -keystore "$FINANCAS_CHAVE" -storepass:env FINANCAS_SENHA $B/financas-voz.aab financas >/dev/null
java -jar "$BUNDLETOOL" validate --bundle=$B/financas-voz.aab >/dev/null
echo "Pronto: $B/financas-voz.aab"
