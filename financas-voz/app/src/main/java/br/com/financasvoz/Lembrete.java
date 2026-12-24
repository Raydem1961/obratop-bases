package br.com.financasvoz;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.AtomicFile;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

/** Uma vez por dia, perto das 9h, avisa o que vence hoje e amanhã. Os textos são preparados pela tela. */
public class Lembrete extends BroadcastReceiver {
    static final String AVISAR = "br.com.financasvoz.AVISAR";
    private static final String CANAL = "vencimentos";
    private static final LocalTime HORA = LocalTime.of(9, 0);

    private static AtomicFile arquivo(Context c) { return new AtomicFile(new File(c.getFilesDir(), "lembretes.json")); }

    static void guardar(Context c, String json) {
        AtomicFile f = arquivo(c);
        FileOutputStream o = null;
        try {
            o = f.startWrite();
            o.write(json.getBytes(StandardCharsets.UTF_8));
            f.finishWrite(o);
        } catch (IOException e) {
            if (o != null) f.failWrite(o);
        }
        agendar(c);
    }

    static void agendar(Context c) {
        AlarmManager a = c.getSystemService(AlarmManager.class);
        if (a == null) return;
        LocalDateTime agora = LocalDateTime.now(), q = agora.toLocalDate().atTime(HORA);
        if (!q.isAfter(agora)) q = q.plusDays(1);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Lembrete.class).setAction(AVISAR),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, q.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), p);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        agendar(c); // reinício do celular, atualização do app ou aviso de hoje: sempre deixa o próximo marcado
        if (AVISAR.equals(i.getAction())) avisar(c);
    }

    private static void avisar(Context c) {
        String texto;
        try {
            texto = new JSONObject(new String(arquivo(c).readFully(), StandardCharsets.UTF_8)).optString(LocalDate.now().toString(), "");
        } catch (IOException | JSONException e) {
            return;
        }
        NotificationManager n = c.getSystemService(NotificationManager.class);
        if (texto.isEmpty() || n == null || !n.areNotificationsEnabled()) return;
        n.createNotificationChannel(new NotificationChannel(CANAL, "Pagamentos e recebimentos", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent abrir = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // Com a tela bloqueada aparece só a versão sem nomes nem valores.
        Notification publica = new Notification.Builder(c, CANAL).setSmallIcon(R.drawable.aviso).setContentTitle("Finanças por Voz")
                .setContentText("Você tem itens na agenda.").build();
        n.notify(1, new Notification.Builder(c, CANAL).setSmallIcon(R.drawable.aviso).setContentTitle("Agenda de pagamentos e recebimentos")
                .setContentText(texto).setStyle(new Notification.BigTextStyle().bigText(texto)).setContentIntent(abrir).setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publica).build());
    }
}
