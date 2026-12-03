import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { Linking, Platform, View } from 'react-native';
import Text from '@/components/ui/Text';
import AppContainer from '@/components/layout/AppContainer';
import Button from '@/components/ui/Button';
import RefreshableScrollView from '@/components/common/RefreshableScrollView';
import { Banner, Card, IconTile, ScreenHeader, styles as kit } from '@/components/ui/kit';
import { API_URL, requestJson } from '@/api/http';
import { useAuth } from '@/hooks/useAuth';
import { Colors } from '@/theme';

type Status = { tone: 'success' | 'danger' | 'info'; text: string } | null;

/** Conexión del respaldo en Google Drive. Solo administradores; los trabajadores no conectan nada. */
export default function StorageScreen() {
  const { user, token } = useAuth();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState<'connect' | 'test' | null>(null);
  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token || user?.role !== 'ADMIN') return;
    let active = true;
    setLoading(true);
    requestJson(`${API_URL}/storage`, { headers: { Authorization: `Bearer ${token}` } })
      .then(result => { if (active) setFolderId(result.storage?.RootFolderId ?? null); })
      .catch(err => { if (active) setStatus({ tone: 'danger', text: err instanceof Error ? err.message : 'No fue posible consultar la conexión.' }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, user?.role, attempt]);
  if (user?.role !== 'ADMIN') return <Redirect href="/(protected)/(tabs)" />;

  async function run(action: 'connect' | 'test') {
    if (busy || !token) return;
    setBusy(action);
    setStatus(null);
    try {
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      if (action === 'connect') {
        const result = await requestJson(`${API_URL}/storage/google-drive/connect`, { headers });
        setAuthorizationUrl(result.authorizationUrl);
        // En la web, una ventana abierta después de esperar al servidor la bloquea el navegador: se usa la misma pestaña.
        if (Platform.OS === 'web') { window.location.assign(result.authorizationUrl); return; }
        await Linking.openURL(result.authorizationUrl).catch(() => undefined);
        setStatus({ tone: 'info', text: 'Se abrió Google. Elige la cuenta donde quieres guardar las boletas y acepta. Luego vuelve aquí y pulsa «Comprobar conexión».' });
      } else {
        await requestJson(`${API_URL}/storage/google-drive/test`, { headers });
        setStatus({ tone: 'success', text: 'Conexión correcta: las fotos de las boletas se guardan en Drive.' });
        setAttempt(value => value + 1);
      }
    } catch (err) {
      setStatus({ tone: 'danger', text: err instanceof Error ? err.message : 'No fue posible completar la conexión.' });
    } finally { setBusy(null); }
  }

  const folderUrl = folderId ? `https://drive.google.com/drive/folders/${folderId}` : null;
  return <AppContainer>
    <RefreshableScrollView refreshing={loading} onRefresh={() => setAttempt(value => value + 1)} contentContainerStyle={{ gap: 18 }} keyboardShouldPersistTaps="handled">
      <ScreenHeader back eyebrow="Administración" title="Google Drive" subtitle="Respaldo de las fotos de las boletas de toda la empresa." />

      <Card style={{ gap: 14 }}>
        <View style={[kit.row, { gap: 12 }]}>
          <IconTile icon={folderId ? 'cloud-done-outline' : 'cloud-offline-outline'} tone={folderId ? 'success' : 'warning'} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '700', fontSize: 16 }}>{loading ? 'Consultando…' : folderId ? 'Drive conectado' : 'Drive sin conectar'}</Text>
            <Text style={kit.caption}>{folderId ? 'Carpeta «Clepit Gestión de Boletas»' : 'Mientras tanto, las fotos se guardan en el servidor de la app.'}</Text>
          </View>
        </View>
        {folderUrl ? <Button variant="secondary" icon="open-outline" title="Abrir la carpeta en Drive" onPress={() => { void Linking.openURL(folderUrl); }} /> : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={{ fontWeight: '700', fontSize: 15 }}>Cómo se ordenan</Text>
        {[
          ['folder-outline', 'Clepit Gestión de Boletas › 2026 › 12 - Diciembre'],
          ['document-text-outline', 'Cada foto lleva fecha, persona y número de boleta en su nombre.'],
          ['swap-horizontal-outline', 'Si se corrige la fecha de una boleta, su foto se mueve sola a la carpeta del mes que corresponde.'],
          ['lock-closed-outline', 'La app solo ve los archivos que ella misma crea. No lee el resto de tu Drive.'],
        ].map(([icon, text]) => <View key={text} style={[kit.row, { gap: 10, alignItems: 'flex-start' }]}>
          <IconTile icon={icon as never} tone="neutral" size={30} />
          <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: Colors.textSecondary }}>{text}</Text>
        </View>)}
      </Card>

      {status ? <Banner tone={status.tone}>{status.text}</Banner> : null}

      <View style={{ gap: 10 }}>
        {folderId ? <Button icon="checkmark-circle-outline" title="Comprobar conexión" loading={busy === 'test'} disabled={loading || Boolean(busy)} onPress={() => run('test')} /> : null}
        <Button variant={folderId ? 'secondary' : 'primary'} icon="logo-google" title={folderId ? 'Renovar permiso de Google' : 'Conectar Google Drive'} loading={busy === 'connect'} disabled={loading || Boolean(busy)} onPress={() => run('connect')} />
        {authorizationUrl ? <Button variant="ghost" title="Abrir Google de nuevo" onPress={() => { void Linking.openURL(authorizationUrl); }} /> : null}
        {!folderId && authorizationUrl ? <Button variant="ghost" title="Ya autoricé: actualizar" onPress={() => setAttempt(value => value + 1)} /> : null}
      </View>
      <Text style={[kit.caption, { textAlign: 'center' }]}>Usa la cuenta de Google de la empresa: la carpeta quedará en su Drive.</Text>
    </RefreshableScrollView>
  </AppContainer>;
}
