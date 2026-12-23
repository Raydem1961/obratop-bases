package br.com.financasvoz;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.AtomicFile;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;

/** Mostra a tela (assets/index.html) e oferece a ela voz, fala e gravação no aparelho. */
public class MainActivity extends Activity {
    private static final int PEDE_MICROFONE = 1, EXPORTA = 2, IMPORTA = 3;
    private static final int LIMITE_ARQUIVO = 20 * 1024 * 1024;

    private WebView web;
    private SpeechRecognizer ouvido;
    private TextToSpeech voz;
    private boolean vozPronta, vozFalhou;
    private String falaPendente;
    private int sequencia;
    private String conteudoExportar;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        FrameLayout raiz = new FrameLayout(this);
        raiz.setBackgroundColor(getColor(R.color.fundo));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fundo));
        raiz.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            raiz.setOnApplyWindowInsetsListener((v, i) -> {
                Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(raiz);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // a tela nunca sai da página do próprio aplicativo
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // O motor da tela caiu: recria a tela. O que já foi gravado está no arquivo.
                if (v == web) {
                    raiz.removeView(v);
                    web = null;
                    v.destroy();
                    recreate();
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Ponte(), "Android");
        web.loadUrl("file:///android_asset/index.html");

        voz = new TextToSpeech(this, st -> runOnUiThread(() -> {
            if (voz == null) return;
            if (st == TextToSpeech.SUCCESS && voz.setLanguage(new Locale("pt", "BR")) >= TextToSpeech.LANG_AVAILABLE) vozPronta = true;
            else vozFalhou = true;
            if (falaPendente != null) {
                String t = falaPendente;
                falaPendente = null;
                falar(t);
            }
        }));
        voz.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { fim(id); }
            @Override public void onError(String id) { fim(id); }
            private void fim(String id) {
                runOnUiThread(() -> { if (id.equals("f" + sequencia)) js("Voz.falou()"); });
            }
        });
    }

    private void js(String codigo) {
        if (web != null) web.evaluateJavascript(codigo, null);
    }

    private static String aspas(String s) {
        return JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    // ---------- fala ----------
    private void falar(String t) {
        if (vozFalhou) { js("Voz.falou()"); return; }
        if (!vozPronta) { falaPendente = t; return; }
        sequencia++;
        if (voz.speak(t, TextToSpeech.QUEUE_FLUSH, null, "f" + sequencia) != TextToSpeech.SUCCESS) js("Voz.falou()");
    }

    private void calar() {
        sequencia++;
        falaPendente = null;
        if (voz != null) voz.stop();
    }

    // ---------- microfone ----------
    private void escutar() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, PEDE_MICROFONE);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { js("Voz.erro('indisponivel')"); return; }
        soltarOuvido();
        ouvido = SpeechRecognizer.createSpeechRecognizer(this);
        ouvido.setRecognitionListener(new Ouvinte(ouvido));
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        ouvido.startListening(i);
    }

    private void soltarOuvido() {
        if (ouvido != null) {
            ouvido.destroy();
            ouvido = null;
        }
    }

    private class Ouvinte implements RecognitionListener {
        private final SpeechRecognizer dono;
        Ouvinte(SpeechRecognizer d) { dono = d; }
        private String texto(Bundle b) {
            ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0);
        }
        @Override public void onResults(Bundle b) {
            if (dono != ouvido) return;
            String t = texto(b);
            js(t.trim().isEmpty() ? "Voz.erro('silencio')" : "Voz.resultado(" + aspas(t) + ")");
        }
        @Override public void onPartialResults(Bundle b) {
            if (dono == ouvido) js("Voz.parcial(" + aspas(texto(b)) + ")");
        }
        @Override public void onRmsChanged(float db) {
            if (dono == ouvido) js("Voz.nivel(" + Math.max(0f, Math.min(1f, (db + 2f) / 12f)) + ")");
        }
        @Override public void onError(int e) {
            if (dono != ouvido) return;
            String c;
            switch (e) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: c = "silencio"; break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: c = "permissao"; break;
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                case SpeechRecognizer.ERROR_SERVER: c = "rede"; break;
                case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: c = "ocupado"; break;
                case 12: // ERROR_LANGUAGE_NOT_SUPPORTED (Android 12+)
                case 13: c = "idioma"; break; // ERROR_LANGUAGE_UNAVAILABLE
                default: c = "outro";
            }
            js("Voz.erro('" + c + "')");
        }
        @Override public void onReadyForSpeech(Bundle b) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onBufferReceived(byte[] b) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onEvent(int t, Bundle b) { }
    }

    @Override
    public void onRequestPermissionsResult(int cod, String[] p, int[] r) {
        super.onRequestPermissionsResult(cod, p, r);
        if (cod != PEDE_MICROFONE) return;
        // A janela de permissão pausa a tela; por isso reabrimos a escuta pela própria tela.
        if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) js("Voz.pausa();document.querySelector('#mic').click()");
        else js("Voz.erro('permissao')");
    }

    // ---------- arquivos ----------
    private AtomicFile arquivo() { return new AtomicFile(new File(getFilesDir(), "financas.json")); }

    private static byte[] lerTudo(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        int n;
        while ((n = in.read(b)) > 0) {
            o.write(b, 0, n);
            if (o.size() > LIMITE_ARQUIVO) throw new IOException("arquivo grande demais");
        }
        return o.toByteArray();
    }

    @Override
    protected void onActivityResult(int cod, int res, Intent dados) {
        super.onActivityResult(cod, res, dados);
        Uri u = res == RESULT_OK && dados != null ? dados.getData() : null;
        if (cod == EXPORTA) {
            String c = conteudoExportar;
            conteudoExportar = null;
            if (u == null) return;
            if (c == null) { js("Voz.aviso('Não consegui salvar o arquivo. Tente de novo.')"); return; }
            try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) {
                if (o == null) throw new IOException("sem acesso");
                o.write(c.getBytes(StandardCharsets.UTF_8));
                o.flush();
                js("Voz.aviso('Arquivo salvo.')");
            } catch (IOException | RuntimeException e) {
                js("Voz.aviso('Não consegui salvar o arquivo. Tente de novo.')");
            }
        } else if (cod == IMPORTA) {
            String t = "";
            if (u != null) {
                try (InputStream in = getContentResolver().openInputStream(u)) {
                    if (in != null) t = new String(lerTudo(in), StandardCharsets.UTF_8);
                } catch (IOException | RuntimeException e) {
                    t = "";
                }
            }
            js("Voz.copiaLida(" + aspas(t) + ")");
        }
    }

    /** Funções que a tela pode chamar. */
    private class Ponte {
        @JavascriptInterface public String carregar() {
            AtomicFile f = arquivo();
            if (!f.getBaseFile().exists() && !new File(getFilesDir(), "financas.json.bak").exists()) return "";
            try {
                return new String(f.readFully(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                return "!ERRO";
            }
        }
        @JavascriptInterface public boolean gravar(String s) {
            AtomicFile f = arquivo();
            FileOutputStream o = null;
            try {
                o = f.startWrite();
                o.write(s.getBytes(StandardCharsets.UTF_8));
                o.flush();
                o.getFD().sync();
                f.finishWrite(o);
                return new String(f.readFully(), StandardCharsets.UTF_8).equals(s);
            } catch (IOException e) {
                if (o != null) f.failWrite(o);
                return false;
            }
        }
        @JavascriptInterface public boolean separarDanificado() {
            return arquivo().getBaseFile().renameTo(new File(getFilesDir(), "danificado-" + System.currentTimeMillis() + ".json"));
        }
        @JavascriptInterface public void escutar() { runOnUiThread(MainActivity.this::escutar); }
        @JavascriptInterface public void pararEscuta() { runOnUiThread(MainActivity.this::soltarOuvido); }
        @JavascriptInterface public void falar(String t) { runOnUiThread(() -> MainActivity.this.falar(t)); }
        @JavascriptInterface public void calar() { runOnUiThread(MainActivity.this::calar); }
        @JavascriptInterface public void exportar(String nome, String tipo, String texto) {
            runOnUiThread(() -> {
                conteudoExportar = texto;
                abrir(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(tipo).putExtra(Intent.EXTRA_TITLE, nome), EXPORTA);
            });
        }
        @JavascriptInterface public void abrirCopia() {
            runOnUiThread(() -> abrir(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), IMPORTA));
        }
    }

    private void abrir(Intent i, int cod) {
        try {
            startActivityForResult(i.addCategory(Intent.CATEGORY_OPENABLE), cod);
        } catch (ActivityNotFoundException e) {
            js("Voz.aviso('Não encontrei o gerenciador de arquivos do celular.')");
        }
    }

    // ---------- ciclo de vida ----------
    @Override
    protected void onStop() {
        super.onStop();
        soltarOuvido();
        calar();
        js("Voz.pausa()");
    }

    @Override
    protected void onRestart() {
        super.onRestart();
        js("Voz.volta()");
    }

    @Override
    public void onBackPressed() {
        if (web == null) return;
        web.evaluateJavascript("Voz.voltar()", r -> { if (!"true".equals(r)) finish(); });
    }

    @Override
    protected void onDestroy() {
        soltarOuvido();
        if (voz != null) { voz.shutdown(); voz = null; }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
