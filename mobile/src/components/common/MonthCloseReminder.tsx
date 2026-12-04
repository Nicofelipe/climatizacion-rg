import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Button from '@/components/ui/Button';
import { Banner } from '@/components/ui/kit';
import { monthLabel } from '@/utils/dates';
import { closingMonth } from '@/utils/monthClose';

/** Recordatorio de cierre para el administrador: revisar pendientes y descargar el Excel del mes para la contadora. */
export default function MonthCloseReminder({ pending, onReview }: { pending: number; onReview: () => void }) {
  const closing = closingMonth();
  const key = closing ? `clepit.monthClose.${closing.period}` : '';
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    if (!key) return;
    let active = true;
    AsyncStorage.getItem(key).then(value => { if (active) setHidden(value === 'done'); }).catch(() => { if (active) setHidden(false); });
    return () => { active = false; };
  }, [key]);
  if (!closing || hidden) return null;
  const name = monthLabel(closing.period);
  const when = closing.ended ? `${name[0].toUpperCase()}${name.slice(1)} ya terminó.` : closing.daysLeft ? `Quedan ${closing.daysLeft} ${closing.daysLeft === 1 ? 'día' : 'días'} de ${name}.` : `Hoy termina ${name}.`;
  const dismiss = () => { setHidden(true); AsyncStorage.setItem(key, 'done').catch(() => {}); };
  return <Banner tone="info" icon="calendar-outline" title={`Cierre de ${name}`}
    action={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {pending ? <Button compact title={`Revisar ${pending} pendiente${pending === 1 ? '' : 's'}`} onPress={onReview} /> : null}
      <Button compact variant={pending ? 'secondary' : 'primary'} icon="download-outline" title="Excel del mes" onPress={() => router.push({ pathname: '/(protected)/(tabs)/reports', params: { period: closing.period } })} />
      <Button compact variant="ghost" title="Listo" onPress={dismiss} />
    </View>}>
    {`${when} ${pending ? 'Aprueba o rechaza las pendientes y descarga' : 'Descarga'} el Excel del mes para tu contadora.`}
  </Banner>;
}
