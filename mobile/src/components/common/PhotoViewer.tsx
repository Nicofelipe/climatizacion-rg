import { Image, Modal, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '@/components/ui/Button';
import { Colors } from '@/theme';

/*
 * Android no dibuja imágenes de más de ~4096 px por lado (las cámaras actuales sacan 4000–8000 px):
 * sin reducirlas, el visor queda negro. Por eso la foto siempre se reduce al tamaño en que se muestra
 * (resizeMethod="resize") y la vista ampliada nunca pasa de ese límite.
 */
const MAX_SIDE = 4000;

/** Foto a pantalla completa: ajustada o ampliada para comprobar los números pequeños. */
export default function PhotoViewer({ uri, visible, onClose }: { uri: string | null; visible: boolean; onClose: () => void }) {
  const screen = useWindowDimensions();
  const [zoom, setZoom] = useState(false);
  const [ratio, setRatio] = useState(1.4);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (!visible) setZoom(false); }, [visible]);
  useEffect(() => {
    setFailed(false);
    if (uri) Image.getSize(uri, (width, height) => { if (width && height) setRatio(height / width); }, () => {});
  }, [uri]);
  // Ancho ampliado: casi el doble de la pantalla, sin que ningún lado pase del límite.
  const wide = Math.max(900, screen.width * 1.8);
  const width = Math.round(Math.min(wide, MAX_SIDE, MAX_SIDE / ratio));
  const height = Math.round(width * ratio);
  const photo = { uri: uri ?? undefined };
  return <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0B2324', padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Cerrar" icon="close" variant="secondary" compact onPress={onClose} style={{ flex: 1 }} />
        {!failed && <Button title={zoom ? 'Ver completa' : 'Ampliar'} icon={zoom ? 'contract-outline' : 'expand-outline'} compact onPress={() => setZoom(value => !value)} style={{ flex: 1 }} />}
      </View>
      {!uri ? null : failed
        ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ color: Colors.white, textAlign: 'center', fontSize: 16 }}>No fue posible mostrar la foto en grande. Revísala en la vista anterior o vuelve a tomarla.</Text>
        </View>
        : zoom
          ? <ScrollView horizontal><ScrollView nestedScrollEnabled>
            <Image source={photo} accessibilityLabel="Foto ampliada de la boleta" style={{ width, height, backgroundColor: Colors.white }} resizeMode="contain" resizeMethod="resize" onError={() => setFailed(true)} />
          </ScrollView></ScrollView>
          : <Image source={photo} accessibilityLabel="Foto de la boleta" style={{ flex: 1, width: '100%' }} resizeMode="contain" resizeMethod="resize" onError={() => setFailed(true)} />}
    </SafeAreaView>
  </Modal>;
}
