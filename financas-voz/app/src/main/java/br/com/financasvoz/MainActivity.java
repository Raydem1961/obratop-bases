package br.com.financasvoz;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Insets;
import android.graphics.drawable.Icon;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.AtomicFile;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;

/** Mostra a tela (assets/index.html) e oferece a ela voz, fala e gravação no aparelho. */
public class MainActivity extends Activity {
    private static final int PEDE_MICROFONE = 1, EXPORTA = 2, IMPORTA = 3, PEDE_AVISOS = 4;
    private static final int LIMITE_ARQUIVO = 20 * 1024 * 1024;

    private static final String FALAR = "br.com.financasvoz.FALAR";
    private static final long TOLERANCIA_MS = 30_000; // sair por menos que isso não pede a digital de novo

    private WebView web;
    private LinearLayout trava;
    private TextView avisoTrava;
    private boolean bloqueado, pedindo, pedirAoVoltar, paginaPronta, saudar, ouvirAoAbrir, naFrente, retentou, ouvidoPronto, trocouVozes;
    private long saiuEm;
    private String copiaEmEspera, recado;
    private SpeechRecognizer ouvido;
    private volatile TextToSpeech voz;
    private volatile boolean vozPronta, vozFalhou;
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
        criarTrava(raiz);
        bloquear();
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false); // esconde os valores na lista de apps recentes
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            raiz.setOnApplyWindowInsetsListener((v, i) -> {
                Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); // o teclado não cobre o campo do nome
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(raiz);
        // Do Android 13 em diante o gesto de voltar chega por aqui; no 16, onBackPressed nem é mais chamado.
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::voltar);
        if (estado == null) verAtalho(getIntent());
        else ouvirAoAbrir = estado.getBoolean("ouvir"); // a tela foi recriada antes de atender o atalho
        publicarAtalho();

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
            public void onPageFinished(WebView v, String url) {
                paginaFicouPronta();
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

        iniciarVoz();
    }

    /** A própria página avisa que terminou de montar; onPageFinished fica de reserva, porque às vezes demora ou não vem. */
    private void paginaFicouPronta() {
        if (web == null) return;
        paginaPronta = true;
        if (recado != null && !bloqueado) {
            String r = recado;
            recado = null;
            js(r);
        }
        cumprimentar();
    }

    /** Para o que não pode se perder se a tela foi recriada enquanto a pessoa escolhia um arquivo. */
    private void entregar(String codigo) {
        if (paginaPronta && !bloqueado) js(codigo); else recado = codigo;
    }

    // ---------- voz do aplicativo ----------
    private void iniciarVoz() {
        vozPronta = false;
        vozFalhou = false;
        TextToSpeech[] esta = new TextToSpeech[1];
        esta[0] = new TextToSpeech(this, st -> getMainExecutor().execute(() -> { // pela fila: a falha pode vir antes de a linha abaixo guardar a voz
            if (voz == null || voz != esta[0]) return;
            if (st == TextToSpeech.SUCCESS && voz.setLanguage(new Locale("pt", "BR")) >= TextToSpeech.LANG_AVAILABLE) {
                aplicarVoz();
                vozPronta = true;
            } else vozFalhou = true;
            js("window.Voz&&Voz.vozes()");
            if (falaPendente != null) {
                String t = falaPendente;
                falaPendente = null;
                falar(t);
            }
        }));
        voz = esta[0];
        voz.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { fim(id); }
            @Override public void onError(String id) { fim(id); }
            private void fim(String id) {
                runOnUiThread(() -> { if (id.equals("f" + sequencia)) js("Voz.falou()"); });
            }
        });
    }

    private SharedPreferences ajustes() { return getSharedPreferences("voz", MODE_PRIVATE); }

    /** Nomes das vozes em português do Brasil que funcionam sem internet: assim os valores falados não saem do celular. */
    private static Set<String> vozesDe(TextToSpeech v) {
        Set<String> r = new TreeSet<>();
        try {
            Set<Voice> todas = v == null ? null : v.getVoices();
            if (todas != null) for (Voice x : todas) {
                Locale l = x == null ? null : x.getLocale();
                if (l == null || x.isNetworkConnectionRequired() || !l.getLanguage().matches("pt|por") || !l.getCountry().matches("BR|BRA")) continue;
                if (x.getFeatures() != null && x.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                if (!x.getName().endsWith("-language")) r.add(x.getName()); // "-language" repete a voz padrão
            }
        } catch (RuntimeException e) {
            // alguns serviços de voz não informam a lista; fica só a voz padrão
        }
        return r;
    }

    private void aplicarVoz() {
        SharedPreferences p = ajustes();
        String nome = p.getString("nome", "");
        voz.setLanguage(new Locale("pt", "BR")); // volta à voz padrão; a escolhida, se ainda existir, entra em seguida
        try {
            // Se a voz padrão depender da internet, usa uma que fala no próprio celular: os valores não saem dele.
            Voice padrao = voz.getVoice();
            Set<String> locais = vozesDe(voz);
            if (padrao != null && padrao.isNetworkConnectionRequired() && !locais.isEmpty())
                for (Voice x : voz.getVoices()) if (locais.iterator().next().equals(x.getName())) voz.setVoice(x);
            if (!nome.isEmpty() && vozesDe(voz).contains(nome)) for (Voice x : voz.getVoices()) if (nome.equals(x.getName())) voz.setVoice(x);
        } catch (RuntimeException e) {
            // segue com a voz padrão
        }
        voz.setSpeechRate(p.getFloat("ritmo", 1f));
        voz.setPitch(p.getFloat("tom", 1f));
    }

    private void js(String codigo) {
        if (web != null) web.evaluateJavascript(codigo, null);
    }

    private static String aspas(String s) {
        return JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    // ---------- trava por digital ----------
    private void criarTrava(FrameLayout raiz) {
        float dp = getResources().getDisplayMetrics().density;
        int m = Math.round(24 * dp);
        trava = new LinearLayout(this);
        trava.setOrientation(LinearLayout.VERTICAL);
        trava.setGravity(Gravity.CENTER);
        trava.setPadding(m, m, m, m);
        trava.setBackgroundColor(getColor(R.color.fundo));
        trava.setClickable(true);
        TextView titulo = new TextView(this);
        titulo.setText("Finanças por Voz");
        titulo.setTextSize(26);
        titulo.setTextColor(getColor(R.color.tinta));
        titulo.setGravity(Gravity.CENTER);
        avisoTrava = new TextView(this);
        avisoTrava.setTextSize(17);
        avisoTrava.setTextColor(getColor(R.color.tinta));
        avisoTrava.setGravity(Gravity.CENTER);
        avisoTrava.setPadding(0, m / 2, 0, m);
        Button b = new Button(this);
        b.setText("Desbloquear");
        b.setAllCaps(false);
        b.setTextSize(18);
        b.setOnClickListener(v -> pedirDigital());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        trava.addView(titulo);
        trava.addView(avisoTrava);
        trava.addView(b, lp);
        raiz.addView(trava);
    }

    private void bloquear() {
        if (bloqueado) return;
        bloqueado = true;
        pedirAoVoltar = true;
        soltarOuvido();
        calar();
        avisoTrava.setText("Use sua digital para abrir.");
        trava.setVisibility(View.VISIBLE);
        if (web != null) web.setVisibility(View.INVISIBLE);
    }

    private void liberar() {
        bloqueado = false;
        trava.setVisibility(View.GONE);
        if (web != null) web.setVisibility(View.VISIBLE);
        if (copiaEmEspera != null) {
            String c = copiaEmEspera;
            copiaEmEspera = null;
            entregar(c);
        } else {
            saudar = true;
            if (paginaPronta) paginaFicouPronta();
        }
    }

    /** Avisa a tela, uma vez por desbloqueio, que o app abriu (a saudação é só escrita). Pelo atalho, já começa ouvindo. */
    private void cumprimentar() {
        if (!paginaPronta || bloqueado || !naFrente) return; // o microfone só abre com o aplicativo na frente; onResume tenta de novo
        if (ouvirAoAbrir) {
            ouvirAoAbrir = false;
            saudar = false;
            js("Voz.abriu(true)");
        } else if (saudar) {
            saudar = false;
            js("Voz.abriu()");
        }
    }

    // ---------- atalho do microfone ----------
    private void verAtalho(Intent i) {
        if (i == null || !FALAR.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        ouvirAoAbrir = true;
        setIntent(new Intent(Intent.ACTION_MAIN)); // o mesmo toque não vale duas vezes
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        verAtalho(i); // quem abre o microfone é o onResume, ou o desbloqueio
    }

    @Override
    protected void onSaveInstanceState(Bundle b) {
        super.onSaveInstanceState(b);
        b.putBoolean("ouvir", ouvirAoAbrir);
    }

    private ShortcutInfo atalho() {
        return new ShortcutInfo.Builder(this, "falar").setShortLabel("Falar gasto").setLongLabel("Abrir já ouvindo")
                .setIcon(Icon.createWithResource(this, R.mipmap.ic_falar)).setIntent(new Intent(this, MainActivity.class).setAction(FALAR)).build();
    }

    /** Também aparece ao segurar o dedo no ícone do aplicativo. */
    private void publicarAtalho() {
        ShortcutManager m = getSystemService(ShortcutManager.class);
        try {
            if (m != null) m.setDynamicShortcuts(Collections.singletonList(atalho()));
        } catch (RuntimeException e) {
            // sem o atalho o aplicativo funciona igual
        }
    }

    private void fixarAtalho() {
        ShortcutManager m = getSystemService(ShortcutManager.class);
        boolean ok = false;
        try {
            ok = m != null && m.isRequestPinShortcutSupported() && m.requestPinShortcut(atalho(), null);
        } catch (RuntimeException e) {
            // cai no aviso abaixo
        }
        if (!ok) js("Voz.aviso('A tela inicial do seu celular não aceitou o pedido. Segure o dedo no ícone do aplicativo e arraste Falar gasto para a tela inicial.')");
    }

    private void pedirDigital() {
        if (!bloqueado || pedindo) return;
        pedirAoVoltar = false;
        KeyguardManager k = getSystemService(KeyguardManager.class);
        if (k == null || !k.isDeviceSecure()) {
            // Sem bloqueio de tela não existe digital para conferir; barrar deixaria a pessoa sem acesso aos próprios dados.
            liberar();
            js("Voz.aviso('Seu celular está sem bloqueio de tela, então o aplicativo abriu sem proteção. Cadastre um PIN e sua digital nas Configurações.')");
            return;
        }
        BiometricPrompt.Builder p = new BiometricPrompt.Builder(this)
                .setTitle("Finanças por Voz")
                .setSubtitle("Use sua digital ou a senha do celular")
                .setConfirmationRequired(false);
        if (Build.VERSION.SDK_INT >= 30) {
            p.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        } else {
            p.setDeviceCredentialAllowed(true);
        }
        pedindo = true;
        try {
            p.build().authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                    pedindo = false;
                    liberar();
                }
                @Override public void onAuthenticationError(int cod, CharSequence msg) {
                    pedindo = false;
                    if (cod == BiometricPrompt.BIOMETRIC_ERROR_CANCELED) pedirAoVoltar = true; // o sistema cancelou, não a pessoa
                    avisoTrava.setText(cod == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT || cod == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT
                            ? "Muitas tentativas. Espere um pouco ou desbloqueie o celular com a senha."
                            : "Toque em Desbloquear para tentar de novo.");
                }
            });
        } catch (RuntimeException e) {
            pedindo = false;
            avisoTrava.setText("Não consegui abrir a leitura da digital. Toque em Desbloquear para tentar de novo.");
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (saiuEm != 0 && SystemClock.elapsedRealtime() - saiuEm > TOLERANCIA_MS) bloquear();
        saiuEm = 0;
    }

    @Override
    protected void onResume() {
        super.onResume();
        naFrente = true;
        if (bloqueado && pedirAoVoltar) pedirDigital();
        else cumprimentar();
    }

    @Override
    protected void onPause() {
        super.onPause();
        naFrente = false;
    }

    // ---------- fala ----------
    private void falar(String t) {
        if (bloqueado || web == null || voz == null) return;
        if (vozFalhou) { js("Voz.falou()"); return; }
        if (!vozPronta) { falaPendente = t; return; }
        sequencia++;
        if (voz.speak(t, TextToSpeech.QUEUE_FLUSH, null, "f" + sequencia) != TextToSpeech.SUCCESS) js("Voz.falou()");
        else vigiarFala(sequencia, 0);
    }

    /** Algumas vozes não avisam que terminaram. Quando o silêncio se confirma, segue como se tivessem avisado; a tela ignora o aviso repetido. */
    private void vigiarFala(int seq, int quieta) {
        if (web == null) return;
        web.postDelayed(() -> {
            if (web == null || voz == null || seq != sequencia) return;
            int q = voz.isSpeaking() ? 0 : quieta + 1;
            if (q >= 4) js("Voz.falou()"); else vigiarFala(seq, q);
        }, 500);
    }

    private void calar() {
        sequencia++;
        falaPendente = null;
        if (voz != null) voz.stop();
    }

    // ---------- microfone ----------
    private void escutar() {
        retentou = false;
        iniciarEscuta();
    }

    private void iniciarEscuta() {
        if (bloqueado || web == null) return;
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
        ouvidoPronto = false;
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
            // Logo depois da digital ou da fala, o serviço de voz pode ainda estar ocupado: tenta mais uma vez antes de avisar.
            boolean passageiro = e == SpeechRecognizer.ERROR_CLIENT || e == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || e == SpeechRecognizer.ERROR_AUDIO || e == 11; // 11: serviço desconectado
            if (passageiro && !retentou && web != null && !ouvidoPronto) {
                retentou = true;
                web.postDelayed(() -> { if (dono == ouvido && naFrente && !bloqueado) iniciarEscuta(); }, 500);
                return;
            }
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
        @Override public void onReadyForSpeech(Bundle b) { if (dono == ouvido) ouvidoPronto = true; }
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
            if (c == null) { entregar("Voz.aviso('Não consegui salvar o arquivo. Tente de novo.')"); return; }
            try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) {
                if (o == null) throw new IOException("sem acesso");
                o.write(c.getBytes(StandardCharsets.UTF_8));
                o.flush();
                js("Voz.salvou()");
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
            // Com a trava ativa, a pergunta "Confirma?" só aparece depois da digital.
            String c = "Voz.copiaLida(" + aspas(t) + ")";
            if (bloqueado) copiaEmEspera = c; else js(c);
        }
    }

    /** Funções que a tela pode chamar. */
    private class Ponte {
        @JavascriptInterface public void pronta() { runOnUiThread(MainActivity.this::paginaFicouPronta); }
        /** { pronta, falhou, atual, ritmo, tom, lista: [nomes] } */
        @JavascriptInterface public String vozes() {
            SharedPreferences p = ajustes();
            try {
                return new JSONObject().put("pronta", vozPronta).put("falhou", vozFalhou).put("atual", p.getString("nome", ""))
                        .put("ritmo", (double) p.getFloat("ritmo", 1f)).put("tom", (double) p.getFloat("tom", 1f))
                        .put("lista", new JSONArray(vozPronta ? vozesDe(voz) : new TreeSet<String>())).toString();
            } catch (JSONException e) {
                return "";
            }
        }
        @JavascriptInterface public void usarVoz(String nome, float ritmo, float tom) {
            ajustes().edit().putString("nome", nome).putFloat("ritmo", Math.max(0.5f, Math.min(2f, ritmo))).putFloat("tom", Math.max(0.5f, Math.min(2f, tom))).apply();
            runOnUiThread(() -> { if (voz != null && vozPronta) aplicarVoz(); });
        }
        /** Abre a tela do Android em que se baixam vozes e se escolhe entre Google e Samsung. */
        @JavascriptInterface public void maisVozes() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent("com.android.settings.TTS_SETTINGS"));
                    trocouVozes = true;
                } catch (RuntimeException e) {
                    js("Voz.aviso('Abra as Configurações do celular e procure por conversão de texto em voz.')");
                }
            });
        }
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
        /** textos: { "AAAA-MM-DD": "aviso do dia" }. pedir: há algo novo na agenda, então vale pedir a permissão de avisar. */
        @JavascriptInterface public void lembretes(String textos, boolean pedir) {
            Lembrete.guardar(getApplicationContext(), textos);
            if (pedir && Build.VERSION.SDK_INT >= 33) runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PEDE_AVISOS);
            });
        }
        @JavascriptInterface public void fixarAtalho() { runOnUiThread(MainActivity.this::fixarAtalho); }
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
        saiuEm = SystemClock.elapsedRealtime();
        soltarOuvido();
        calar();
        js("Voz.pausa()");
    }

    @Override
    protected void onRestart() {
        super.onRestart();
        if (trocouVozes) { // o serviço de voz pode ter mudado: começa de novo com ele
            trocouVozes = false;
            if (voz != null) voz.shutdown();
            iniciarVoz();
        }
        js("Voz.volta()");
    }

    @Override
    public void onBackPressed() { voltar(); }

    private void voltar() {
        if (web == null) return;
        if (bloqueado) { moveTaskToBack(true); return; }
        if (!paginaPronta) { finish(); return; } // a tela ainda não responde: sair não pode depender dela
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
