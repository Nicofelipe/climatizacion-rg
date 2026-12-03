import { router } from 'expo-router';
import Head from 'expo-router/head';
import { ScrollView, StyleSheet, View } from 'react-native';
import Button from '@/components/ui/Button';
import Text from '@/components/ui/Text';
import { Card } from '@/components/ui/kit';
import { Colors } from '@/theme';

// Página pública: la exige Google para publicar el inicio de sesión y el acceso a Drive.
const sections: [string, string[]][] = [
  ['Qué es Clepit Gestión de Boletas', [
    'Es una herramienta interna para que las personas de una empresa registren sus boletas y facturas de gastos, y para que la administración las revise y las entregue a contabilidad.',
  ]],
  ['Qué datos usamos', [
    'Tu nombre, correo, RUT y rol dentro de la empresa, que registra la administración.',
    'Las boletas que rindes: foto, número, fecha, comercio, montos, IVA y la descripción que escribas.',
    'El historial de cada boleta: quién la registró, aprobó, rechazó o corrigió, cuándo y por qué.',
    'Si entras con Google, recibimos tu nombre, tu correo y un identificador de tu cuenta. No recibimos tu contraseña de Google.',
  ]],
  ['Para qué los usamos', [
    'Solo para registrar, revisar y reportar los gastos de tu empresa. No vendemos datos, no mostramos publicidad y no los usamos para otros fines.',
    'La foto se lee primero en tu teléfono o navegador. Si la lectura avanzada está activada, también se envía a Google Gemini solo para extraer sus datos (folio, fecha, comercio y montos). En el plan gratuito de Google, esas fotos pueden ser revisadas por Google para mejorar sus servicios, por eso conviene fotografiar solo la boleta.',
  ]],
  ['Google Drive', [
    'Si la administración conecta Google Drive, la app guarda las fotos de las boletas en una carpeta de esa cuenta, ordenadas por año y mes.',
    'La app solo puede ver y modificar los archivos que ella misma creó en Drive (permiso «drive.file»). No lee el resto de tus archivos.',
    'El uso de la información recibida de las API de Google se ajusta a la Política de Datos de Usuario de los Servicios de API de Google, incluidos los requisitos de uso limitado.',
  ]],
  ['Dónde se guardan y quién los ve', [
    'En un servidor propio, con conexión cifrada (HTTPS), y en el Drive de la empresa si está conectado.',
    'Cada persona ve sus propias boletas. La administración de su empresa ve las de toda la empresa. Ninguna empresa ve los datos de otra.',
    'Se hacen respaldos diarios de la base de datos y de las fotos.',
  ]],
  ['Cuánto tiempo', [
    'Las boletas y su historial se conservan mientras la empresa use el servicio, por el respaldo contable que exige la ley. Una boleta retirada se oculta del listado, pero conserva su historial.',
  ]],
  ['Tus derechos', [
    'Puedes pedir a la administración de tu empresa que revise, corrija o elimine tus datos personales, conforme a la Ley 19.628 sobre protección de la vida privada.',
    'Puedes quitar el acceso de la app a tu cuenta de Google en cualquier momento desde myaccount.google.com/permissions.',
  ]],
  ['Contacto', [
    'Para consultas sobre privacidad escribe a la administración de tu empresa. El correo de contacto también aparece en la pantalla de Google al iniciar sesión.',
  ]],
];

export default function PrivacyPolicy() {
  return <ScrollView style={{ backgroundColor: Colors.background }} contentContainerStyle={s.page}>
    <Head><title>Política de privacidad · Clepit Gestión de Boletas</title></Head>
    <View style={s.column}>
      <View style={{ gap: 8 }}>
        <Text style={s.eyebrow}>Clepit Gestión de Boletas</Text>
        <Text style={s.title}>Política de privacidad</Text>
        <Text style={s.updated}>Vigente desde el 1 de diciembre de 2026</Text>
      </View>
      {sections.map(([title, paragraphs]) => <Card key={title} style={{ gap: 10 }}>
        <Text style={s.heading}>{title}</Text>
        {paragraphs.map(text => <Text key={text} style={s.body}>{text}</Text>)}
      </Card>)}
      <Button variant="ghost" title="Ir a Clepit Gestión de Boletas" onPress={() => router.replace('/')} />
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { paddingVertical: 40, paddingHorizontal: 18 },
  column: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 16 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase', color: Colors.primary },
  title: { fontSize: 34, fontWeight: '700', color: Colors.text, letterSpacing: -0.5 },
  updated: { fontSize: 14, color: Colors.textMuted },
  heading: { fontSize: 17, fontWeight: '700', color: Colors.text },
  body: { fontSize: 15, lineHeight: 23, color: Colors.textSecondary },
});
