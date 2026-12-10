import { Link } from 'react-router';

import { useGoBack } from '@/app/navigation';
import { useLogout, useSession } from '@/features/auth/queries';
import { useTitle } from '@/hooks/use-title';
import { instrument, useInstrument, type ConnectionState } from '@/services/midi/instrument';
import type { MidiDevice } from '@/services/midi/types';
import {
  BackIcon,
  Button,
  ChevronRightIcon,
  IconTile,
  Panel,
  PianoIcon,
  ProfileIcon,
  RoundButton,
  Screen,
  ScreenHeader,
  StatTile,
  StatusTag,
  UsbIcon,
} from '@/ui';

import s from './instrument.module.css';
import { KeyCheck } from './key-check';

const TRANSPORT: Record<MidiDevice['transport'], string> = { usb: 'Кабель USB', virtual: 'Экранная клавиатура' };

const deviceSub = (device: MidiDevice) =>
  device.transport === 'virtual' ? 'Для разработки без пианино' : [device.manufacturer, TRANSPORT[device.transport]].filter(Boolean).join(' · ');

function iconTone(state: ConnectionState): 'off' | 'lost' | undefined {
  return state === 'lost' ? 'lost' : state === 'disconnected' ? 'off' : undefined;
}

/**
 * Профиль (объём apps/mobile, вид — холст «Профиль»): вход на экран «Инструмент» со статусом
 * подключения и место под статистику — «Скоро», без цифр.
 */
export function ProfileScreen() {
  useTitle('Профиль');
  const device = useInstrument((st) => st.device);
  const state = useInstrument((st) => st.state);
  return (
    <Screen label="Профиль">
      <ScreenHeader eyebrow="Инструмент и прогресс" title="Профиль" />
      <AccountPanel />
      <div className={s.sectionHead} style={{ marginTop: 26 }}>
        <span className="caps">Инструмент</span>
      </div>
      <Panel label="Инструмент">
        <Link to="/instrument" className={s.dev} aria-label={`Инструмент: ${device?.name ?? 'не подключено'}`}>
          <IconTile size={52} tone={iconTone(state)}>
            <PianoIcon size={26} />
          </IconTile>
          <span className={s.devText}>
            <span className={s.devName}>{device?.name ?? 'Инструмент'}</span>
            <span className={`sub ${s.devSub}`}>{device ? deviceSub(device) : 'Кабель USB · Web MIDI'}</span>
          </span>
          <ChevronRightIcon size={18} className={s.chev} />
        </Link>
        <div className={s.statusRow}>
          <StatusTag state={state} transport={device?.transport} />
        </div>
      </Panel>

      <div className={s.sectionHead} style={{ marginTop: 26 }}>
        <span className="caps">Статистика</span>
        <span className={s.soon}>Скоро</span>
      </div>
      <div className={s.stats}>
        <StatTile label="Время игры" value="—" muted />
        <StatTile label="Дней подряд" value="—" muted />
        <StatTile label="Повторения" value="—" muted />
        <StatTile label="Выучено тактов" value="—" muted />
      </div>
      <p className={s.note}>Здесь появятся время игры, повторения и любимые произведения — когда начнёте играть с подключённым пианино.</p>
    </Screen>
  );
}

/** Аккаунт: почта, с которой вошли, и «Выйти». */
function AccountPanel() {
  const email = useSession().data?.user?.email;
  const logout = useLogout();
  return (
    <>
      <div className={s.sectionHead}>
        <span className="caps">Аккаунт</span>
      </div>
      <Panel label="Аккаунт">
        <div className={s.dev}>
          <IconTile size={52}>
            <ProfileIcon size={24} />
          </IconTile>
          <span className={s.devText}>
            <span className={s.devName}>{email ?? '—'}</span>
            <span className={`sub ${s.devSub}`}>Вход по почте</span>
          </span>
          <Button tone="sec" size="sm" hug disabled={logout.isPending} onClick={() => logout.mutate()}>
            {logout.isPending ? 'Выходим…' : 'Выйти'}
          </Button>
        </div>
        {logout.isError ? <p className={s.note}>Не получилось выйти: нет связи с сервером.</p> : null}
      </Panel>
    </>
  );
}

/**
 * «Инструмент» (объём apps/mobile, вид — холст «Инструмент — проверка клавиш»): статус, список
 * устройств, «Повторить» и «Отключить», проверка клавиш. Подключение — Web MIDI по кабелю USB.
 */
export function InstrumentScreen() {
  useTitle('Инструмент');
  const goBack = useGoBack('/profile');
  const device = useInstrument((st) => st.device);
  const state = useInstrument((st) => st.state);
  const error = useInstrument((st) => st.error);

  return (
    <Screen label="Инструмент">
      <div className={s.topbar}>
        <RoundButton label="Назад" onClick={goBack}>
          <BackIcon size={20} />
        </RoundButton>
        <span className="caps">Профиль</span>
      </div>
      <ScreenHeader eyebrow="Подключение по USB" title="Инструмент" />

      <div className={s.stack}>
        <Panel label="Устройство">
          <div className={s.dev}>
            <IconTile size={52} tone={iconTone(state)}>
              <PianoIcon size={26} />
            </IconTile>
            <span className={s.devText}>
              <span className={s.devName}>{device?.name ?? 'Пианино не подключено'}</span>
              {device ? <span className={`sub ${s.devSub}`}>{deviceSub(device)}</span> : null}
            </span>
          </div>
          {/* Одна кнопка — справа от статуса; две («Связь потеряна») — отдельным рядом под текстом, иначе не влезают. */}
          <div className={s.statusRow}>
            <StatusTag state={state} transport={device?.transport} />
            {state === 'connected' || state === 'connecting' ? (
              <Button size="sm" tone="sec" onClick={() => void instrument.disconnect()}>
                Отключить
              </Button>
            ) : null}
          </div>
          {error ? <p className={s.error}>{error}</p> : null}
          {state === 'lost' && device ? (
            <>
              <p className={s.error}>Кабель отключён или пианино выключено. Подключите его и нажмите «Повторить».</p>
              <div className={s.actions}>
                <Button size="md" onClick={() => void instrument.connect(device)}>
                  Повторить
                </Button>
                <Button size="md" tone="sec" onClick={() => void instrument.disconnect()}>
                  Отключить
                </Button>
              </div>
            </>
          ) : null}
        </Panel>

        {state === 'disconnected' ? <DeviceList /> : null}
        <KeyCheck />
      </div>
    </Screen>
  );
}

/** Найденные устройства: тап подключает. Пока доступа к MIDI нет — кнопка «Подключить MIDI». */
function DeviceList() {
  const devices = useInstrument((st) => st.devices);
  const supported = useInstrument((st) => st.midiSupported);
  const access = useInstrument((st) => st.access);
  const pianos = devices.filter((d) => d.transport !== 'virtual');

  return (
    <Panel title="Устройства">
      {devices.length ? (
        <div className={s.devices}>
          {devices.map((d) => (
            <button key={d.id} type="button" className={s.deviceRow} aria-label={`Подключить: ${d.name}`} onClick={() => void instrument.connect(d)}>
              <span className={s.mini}>{d.transport === 'virtual' ? <PianoIcon size={18} /> : <UsbIcon size={18} />}</span>
              <span className={s.deviceMeta}>
                {d.name}
                <small>{deviceSub(d)}</small>
              </span>
              <ChevronRightIcon size={18} className={s.chev} />
            </button>
          ))}
        </div>
      ) : null}

      {pianos.length === 0 ? (
        <div className={s.devicesFoot}>
          {!supported ? (
            <p className={s.text}>В этом браузере нет Web MIDI — пианино не подключить. Откройте приложение в MIDIWeb Browser.</p>
          ) : access === 'granted' ? (
            <>
              <p className={s.text}>Пианино не найдено. Подключите его кабелем к разъёму USB TO HOST через переходник с OTG — оно появится здесь само.</p>
              <Button tone="sec" size="md" hug onClick={() => void instrument.refresh()}>
                Обновить
              </Button>
            </>
          ) : (
            <>
              <p className={s.text}>
                {access === 'denied'
                  ? 'Доступ к MIDI не выдан. Разрешите его, когда браузер спросит, — иначе приложение не услышит пианино.'
                  : 'Разрешите доступ к MIDI, чтобы приложение видело пианино.'}
              </p>
              <Button size="md" hug disabled={access === 'pending'} onClick={() => void instrument.requestAccess()}>
                Подключить MIDI
              </Button>
            </>
          )}
        </div>
      ) : null}
    </Panel>
  );
}
