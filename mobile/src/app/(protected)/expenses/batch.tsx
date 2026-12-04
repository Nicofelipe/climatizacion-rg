import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { checkDuplicateApi, readReceiptApi, saveExpenseApi } from '@/api/expense.api';
import FormScrollView from '@/components/common/FormScrollView';
import Button from '@/components/ui/Button';
import Text from '@/components/ui/Text';
import { Banner, Card, Pill, ScreenHeader, styles as kit } from '@/components/ui/kit';
import { expenseTypes } from '@/constants/expenseTypes';
import { useAuth } from '@/hooks/useAuth';
import { readingToFields, validateReceipt } from '@/hooks/useReceiptForm';
import { BorderRadius, Colors } from '@/theme';
import { formatCurrency, HIGH_AMOUNT } from '@/utils/currency';
import { mergeReadings } from '@/utils/receiptMerge';
import { draftResult, putDraft } from '@/utils/receiptDraft';
import type { ReceiptReading } from '@/utils/receiptOcrParser';
import { validRut } from '@/utils/receiptText';
import { notifyDataRefresh } from '@/utils/refreshEvents';

/** Fotos por tanda: cada una usa una lectura avanzada (límite de 60 por hora por persona). */
const MAX_ITEMS = 30;

type ItemState = 'queued' | 'reading' | 'saving' | 'saved' | 'needs';
interface Item {
  key: string; uri: string; mimeType: string | null; state: ItemState;
  reading: ReceiptReading | null; reason: string; expenseId: number | null; draftKey: string | null; approved?: boolean;
}

const pills: Record<ItemState, { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' }> = {
  queued: { label: 'En espera', tone: 'neutral' }, reading: { label: 'Leyendo…', tone: 'info' }, saving: { label: 'Guardando…', tone: 'info' },
  saved: { label: 'Guardada', tone: 'success' }, needs: { label: 'Completar', tone: 'warning' },
};

/** Por qué una lectura no se puede guardar sola; vacío si está completa y confiable. */
function needsReason(reading: ReceiptReading) {
  const fields = readingToFields(reading);
  const errors = validateReceipt(fields, true);
  const missing = Object.values(errors).filter(Boolean);
  if (missing.length) return missing[0] as string;
  const doubtful = (['receiptNumber', 'expenseDate', 'totalAmount'] as const).filter(field => reading.confidence[field] !== 'read' && reading.confidence[field] !== 'exact');
  if (doubtful.length) return 'Hay datos que conviene comparar con la foto.';
  if (Number(fields.totalAmount) >= HIGH_AMOUNT) return 'Es un monto alto: confírmalo con la foto.';
  if (reading.warnings.length) return reading.warnings[0];
  return '';
}

/**
 * Carga rápida: varias fotos seguidas. Cada una se lee con la lectura avanzada; si quedó completa y confiable,
 * se guarda sola como pendiente de revisión. Si no, queda para completarla en el formulario con su lectura.
 */
export default function BatchUploadScreen() {
  const { token } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [pickError, setPickError] = useState('');
  const busy = useRef(false);
  const counter = useRef(0);

  const patch = useCallback((key: string, change: Partial<Item>) => {
    setItems(current => current.map(item => item.key === key ? { ...item, ...change } : item));
  }, []);

  // Al volver del formulario, las completadas quedan como guardadas.
  useFocusEffect(useCallback(() => {
    setItems(current => current.map(item => {
      const id = item.draftKey ? draftResult(item.draftKey) : null;
      return id && item.state !== 'saved' ? { ...item, state: 'saved', expenseId: id, reason: '' } : item;
    }));
  }, []));

  const process = useCallback(async (item: Item) => {
    if (!token) return;
    patch(item.key, { state: 'reading' });
    const ai = await readReceiptApi(token, item.uri, item.mimeType);
    if (!ai) { patch(item.key, { state: 'needs', reason: 'No se pudo leer automáticamente. Complétala a mano.' }); return; }
    const reading = mergeReadings(null, ai);
    const reason = needsReason(reading);
    if (reason) { patch(item.key, { state: 'needs', reading, reason }); return; }
    const fields = readingToFields(reading);
    const duplicate = await checkDuplicateApi(token, { receiptNumber: fields.receiptNumber, documentType: fields.documentType, supplierRut: validRut(fields.supplierRut), expenseDate: fields.expenseDate, totalAmount: Number(fields.totalAmount) });
    if (duplicate) { patch(item.key, { state: 'needs', reading, reason: 'Esta boleta ya está registrada. Revísala antes de guardarla otra vez.' }); return; }
    patch(item.key, { state: 'saving', reading });
    try {
      const response = await saveExpenseApi(token, {
        expenseTypeId: fields.typeId!, documentType: fields.documentType, receiptNumber: fields.receiptNumber.trim(), expenseDate: fields.expenseDate,
        totalAmount: Number(fields.totalAmount), vatSource: fields.vatSource, vatAmount: Number(fields.vatAmount) || null,
        specificTaxAmount: fields.vatSource === 'FUEL' ? Number(fields.specificTaxAmount) : null,
        supplierName: fields.supplierName.trim() || null, supplierRut: validRut(fields.supplierRut), description: fields.description.trim() || null,
        imageUri: item.uri, imageMimeType: item.mimeType,
      });
      patch(item.key, { state: 'saved', expenseId: response.expense.Id, reason: '', approved: response.expense.Status === 'APPROVED' });
      notifyDataRefresh();
    } catch (error) {
      patch(item.key, { state: 'needs', reason: error instanceof Error ? error.message : 'No se pudo guardar. Complétala en el formulario.' });
    }
  }, [patch, token]);

  // Una a la vez, en el orden en que se agregaron.
  useEffect(() => {
    if (busy.current) return;
    const next = items.find(item => item.state === 'queued');
    if (!next) return;
    busy.current = true;
    void process(next).finally(() => { busy.current = false; setItems(current => [...current]); });
  }, [items, process]);

  async function pick(camera: boolean) {
    setPickError('');
    const room = MAX_ITEMS - items.length;
    if (room <= 0) { setPickError(`Puedes cargar hasta ${MAX_ITEMS} fotos por tanda. Termina esta y empieza otra.`); return; }
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { setPickError('Permite usar la cámara, o elige las fotos de tu galería.'); return; }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.85 };
      const picked = camera ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, selectionLimit: room, ...(Platform.OS === 'android' ? { legacy: true } : {}) });
      if (picked.canceled || !picked.assets?.length) return;
      const added = picked.assets.slice(0, room).map(asset => ({
        key: `f${counter.current++}`, uri: asset.uri, mimeType: asset.mimeType ?? null, state: 'queued' as const,
        reading: null, reason: '', expenseId: null, draftKey: null,
      }));
      if (picked.assets.length > room) setPickError(`Se agregaron ${room}: el máximo por tanda es ${MAX_ITEMS}.`);
      setItems(current => [...current, ...added]);
    } catch { setPickError('No fue posible abrir la cámara o las fotos.'); }
  }

  function complete(item: Item) {
    const key = putDraft({ uri: item.uri, mimeType: item.mimeType, reading: item.reading });
    patch(item.key, { draftKey: key });
    router.push({ pathname: '/(protected)/expenses/create', params: { draft: key } });
  }

  const count = (state: ItemState) => items.filter(item => item.state === state).length;
  const working = items.some(item => item.state === 'queued' || item.state === 'reading' || item.state === 'saving');
  const saved = count('saved'), needs = count('needs');

  return <View style={kit.page}>
    <FormScrollView contentContainerStyle={kit.narrow}>
      <ScreenHeader back title="Subir varias boletas" subtitle="Elige o toma varias fotos. Las que se lean completas se guardan solas; las demás te esperan para completarlas." />
      <Card>
        <View style={{ gap: 8 }}>
          <Button title="Elegir varias fotos" icon="images-outline" onPress={() => { void pick(false); }} />
          <Button title="Tomar una foto" icon="camera-outline" variant="secondary" onPress={() => { void pick(true); }} />
        </View>
        <Text style={kit.caption}>{`Hasta ${MAX_ITEMS} por tanda. Cada una se guarda igual que si la registraras sola, con su foto respaldada.`}</Text>
        {pickError ? <Text accessibilityRole="alert" style={local.error}>{pickError}</Text> : null}
      </Card>

      {items.length ? <Banner tone={working ? 'info' : needs ? 'warning' : 'success'} icon={working ? 'sync-outline' : needs ? 'alert-circle-outline' : 'checkmark-circle-outline'}
        title={working ? `Procesando ${items.length - saved - needs} de ${items.length}…` : needs ? `${saved} ${saved === 1 ? 'guardada' : 'guardadas'} · ${needs} por completar` : `Listo: ${saved} ${saved === 1 ? 'boleta guardada' : 'boletas guardadas'}`}>
        {working ? 'Puedes seguir agregando fotos mientras tanto.' : needs ? 'Toca «Completar» en cada una: la foto y lo leído ya están cargados.' : 'Quedaron registradas con su foto respaldada.'}
      </Banner> : null}

      {items.map(item => {
        const pill = item.state === 'saved' ? { label: item.approved === undefined ? 'Guardada' : item.approved ? 'Guardada y aprobada' : 'Guardada · por revisar', tone: 'success' as const } : pills[item.state];
        const reading = item.reading;
        const type = expenseTypes.find(value => value.id === reading?.suggestedType)?.name;
        return <Card key={item.key} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Image source={{ uri: item.uri }} style={local.thumb} resizeMode="cover" resizeMethod="resize" />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Pill label={pill.label} tone={pill.tone} />
              {item.state === 'reading' || item.state === 'saving' ? <ActivityIndicator size="small" color={Colors.primary} /> : null}
            </View>
            <Text numberOfLines={1} style={{ fontWeight: '700' }}>{reading?.supplierName || (reading ? 'Comercio sin leer' : 'Boleta')}</Text>
            {reading ? <Text numberOfLines={1} style={kit.caption}>{[reading.receiptNumber && `N° ${reading.receiptNumber}`, reading.expenseDate && reading.expenseDate.split('-').reverse().join('-'), type].filter(Boolean).join(' · ')}</Text> : null}
            {reading?.totalAmount ? <Text style={{ fontWeight: '800', color: Colors.primaryText }}>{formatCurrency(Number(reading.totalAmount))}</Text> : null}
            {item.reason ? <Text style={{ fontSize: 13, lineHeight: 18, color: Colors.warning }}>{item.reason}</Text> : null}
          </View>
          <View style={{ gap: 6 }}>
            {item.state === 'needs' ? <Button compact title="Completar" onPress={() => complete(item)} /> : null}
            {item.state === 'saved' && item.expenseId ? <Button compact variant="secondary" title="Ver" onPress={() => router.push({ pathname: '/(protected)/expenses/[id]', params: { id: String(item.expenseId) } })} /> : null}
            {item.state === 'needs' || item.state === 'queued' ? <Pressable accessibilityRole="button" accessibilityLabel="Quitar esta foto" hitSlop={8} onPress={() => setItems(current => current.filter(value => value.key !== item.key))} style={{ alignSelf: 'center', padding: 4 }}>
              <Ionicons name="trash-outline" size={20} color={Colors.textMuted} />
            </Pressable> : null}
          </View>
        </Card>;
      })}

      {items.length && !working ? <View style={{ gap: 8 }}>
        <Button title="Ir a mis boletas" variant="secondary" onPress={() => router.replace('/(protected)/(tabs)/expenses')} />
        {!needs ? <Button title="Cargar otra tanda" variant="ghost" icon="refresh-outline" onPress={() => setItems([])} /> : null}
      </View> : null}
    </FormScrollView>
  </View>;
}

const local = StyleSheet.create({
  thumb: { width: 64, height: 84, borderRadius: BorderRadius.control, backgroundColor: Colors.surfaceMuted },
  error: { color: Colors.danger, fontSize: 12, lineHeight: 17 },
});
