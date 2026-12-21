import { useEffect, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Warehouse,
  Settings,
  Sun,
  Sunset,
  Moon,
  Volume2,
  VolumeX,
  X,
  SlidersHorizontal,
  Check,
  CloudRain,
  Cloud,
  ChevronsUp,
  RotateCcw,
} from "lucide-react";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/barlow-condensed/latin-900-italic.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow/latin-900-italic.css";

export type Car = {
  id: string;
  name: string;
  grade: string;
  rating: number;
  stats: number[];
  price: number;
  owned: boolean;
  paint: number;
  level: number;
  room: string;
};
const times = ["Day", "Sunset", "Night"] as const;
const modes = ["Highway Rush", "Rival", "Drift"] as const;
const weather = ["Clear", "Cloudy", "Rain"] as const;
type Time = (typeof times)[number];
export type Race = {
  mode: (typeof modes)[number];
  track: string;
  time: Time;
  weather: (typeof weather)[number];
};
export type Preferences = {
  graphics: "Low" | "Medium" | "High";
  controls: "Touch" | "Tilt";
  master: number;
  engine: number;
  sfx: number;
};
type Screen = "Lobby" | "Garage" | "Events" | "Settings";
const money = (n: number) => n.toLocaleString("en-US");
const next = <T,>(values: readonly T[], value: T) =>
  values[(values.indexOf(value) + 1) % values.length];
const paints = ["#ff7224", "#ffce28", "#24a0ff", "#bfd52d", "#bc60fa"];
const icons = { Day: Sun, Sunset, Night: Moon };
function Button({
  name,
  children,
  click,
  css = "",
  active,
  disabled = false,
}: {
  name: string;
  children: ReactNode;
  click: () => void;
  css?: string;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={active}
      className={css}
      onClick={click}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Back({ go }: { go: () => void }) {
  return (
    <Button css="glass back" name="Back" click={go}>
      <ChevronLeft /> Back
    </Button>
  );
}
function Action({
  label,
  click,
  icon,
  secondary = false,
  disabled = false,
}: {
  label: string;
  click: () => void;
  icon?: ReactNode;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      name={label}
      css={"action " + (secondary ? "glass" : "primary")}
      click={click}
      disabled={disabled}
    >
      <span>
        {icon}
        {label}
      </span>
    </Button>
  );
}
function Credit({ amount }: { amount: number }) {
  return (
    <span className="credit">
      <b>C</b>
      {money(amount)}
    </span>
  );
}
function Flag() {
  return (
    <svg viewBox="0 0 28 28" fill="currentColor" aria-hidden="true">
      <path d="M6 2h2L4 26H1.6zM9 3q5-2 10 0t8 0l-2 14q-4 2-8 0t-10 0z" />
      <path
        fill="#fb781e"
        d="M9 3l4.6-.7-.6 4.8-4.6.6zm3.9 4.1l4.5.6-.6 4.8-4.6-.7zm5.2-4.4l4.4 1.1-.6 4.7-4.5-.8zm3.8 5.8l4.4-.6-.6 4.7-4.5.6zM8 12.3l4.2-.5-.7 4.5-4.5.7zm8.8.2l4.4.7-.6 4.8-4.5-1.2z"
      />
    </svg>
  );
}
function Title({ car }: { car: Car }) {
  return (
    <div className="vehicle">
      <div className="badge">
        <b>{car.grade}</b>
        <span>{car.rating + car.level * 4}</span>
      </div>
      <h1>{car.name}</h1>
    </div>
  );
}
export type LobbyProps = {
  car: Car;
  credits: number;
  rank: number;
  time: Time;
  muted: boolean;
  onTime: (time: Time) => void;
  onMute: () => void;
  onSettings: () => void;
  onGarage: () => void;
  onRace: () => void;
};
export function LobbyOverlay(p: LobbyProps) {
  const Light = icons[p.time];
  return (
    <section className="cm layer" aria-label="Lobby">
      <header>
        <div className="flex items-center brandrow">
          <div className="brand" aria-label="Chase Master">
            <i />
            <strong>
              Chase<span>Master</span>
            </strong>
          </div>
          <div className="glass wallet">
            <span className="rank">
              <ChevronsUp /> {p.rank}
            </span>
            <em />
            <Credit amount={p.credits} />
          </div>
        </div>
        <div className="row tools">
          <Button
            name={`Lighting: ${p.time}`}
            click={() => p.onTime(next(times, p.time))}
            css="glass round light"
          >
            <Light />
          </Button>
          <Button
            name={p.muted ? "Unmute" : "Mute"}
            click={p.onMute}
            css="glass round"
          >
            {p.muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button name="Settings" click={p.onSettings} css="glass round">
            <Settings />
          </Button>
        </div>
      </header>
      <footer>
        <Title car={p.car} />
        <div className="row dock">
          <Action
            secondary
            icon={<Warehouse />}
            label="Garage"
            click={p.onGarage}
          />
          <Action label="Race" icon={<Flag />} click={p.onRace} />
        </div>
      </footer>
    </section>
  );
}

export type GarageProps = {
  car: Car;
  credits: number;
  night: boolean;
  loading: boolean;
  onBack: () => void;
  onStep: (direction: 1 | -1) => void;
  onLight: () => void;
  onPaint: (index: number) => void;
  onUpgrade: () => void;
  onSelect: () => void;
  onBuy: () => void;
};
export function GarageOverlay(p: GarageProps) {
  const [tab, set] = useState("Paint");
  const c = p.car;
  return (
    <section className="cm layer garage" aria-label="Garage">
      <header>
        <Back go={p.onBack} />
        <h2>{c.name}</h2>
        <div className="glass wallet">
          <Credit amount={p.credits} />
        </div>
      </header>
      <div className="arrows">
        <Button
          css="round glass"
          name="Previous car"
          click={() => p.onStep(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button css="round glass" name="Next car" click={() => p.onStep(1)}>
          <ChevronRight />
        </Button>
      </div>
      {p.loading && (
        <small className="glass loading" role="status">
          Loading…
        </small>
      )}
      <footer>
        <div className="stats">
          {["Speed", "Accel", "Handling"].map((s, i) => (
            <div key={s}>
              {s}
              <meter min={0} max={100} value={c.stats[i] + c.level * 3} />
            </div>
          ))}
        </div>
        <div className="custom">
          <div className="row">
            <div className="row tabs glass">
              {["Paint", "Upgrades"].map((t) => (
                <Button
                  key={t}
                  active={t === tab}
                  name={t}
                  click={() => set(t)}
                >
                  {t}
                </Button>
              ))}
            </div>
            <Button css="glass round" name="Garage lighting" click={p.onLight}>
              {p.night ? <Moon /> : <Sun />}
            </Button>
          </div>
          <div className="row">
            {tab === "Paint" ? (
              <div className="row palette glass">
                {paints.map((color, i) => (
                  <Button
                    key={color}
                    name={`Paint ${i + 1}`}
                    active={c.paint === i}
                    click={() => p.onPaint(i)}
                  >
                    <i style={{ background: color }} />
                  </Button>
                ))}
              </div>
            ) : (
              <Button
                css="glass upgrade"
                name="Upgrade performance"
                disabled={!c.owned || c.level === 3 || p.credits < 5000}
                click={p.onUpgrade}
              >
                {!c.owned
                  ? "Buy to upgrade"
                  : c.level === 3
                    ? "Max level"
                    : p.credits < 5000
                      ? "Need 5,000"
                      : `Lvl ${c.level} + • 5,000`}
              </Button>
            )}
            <Action
              label={
                c.owned
                  ? "Select"
                  : c.price > p.credits
                    ? `Need ${money(c.price - p.credits)}`
                    : `Buy ${money(c.price)}`
              }
              click={c.owned ? p.onSelect : p.onBuy}
              disabled={!c.owned && c.price > p.credits}
            />
          </div>
        </div>
      </footer>
    </section>
  );
}

const tracks: {
  name: string;
  biome: string;
  pic: number;
  time: Time;
  weather: Race["weather"];
}[] = [
  {
    name: "Passo Sera",
    biome: "Highlands",
    pic: 7,
    time: "Sunset",
    weather: "Clear",
  },
  { name: "Neon Mile", biome: "City", pic: 4, time: "Night", weather: "Rain" },
  {
    name: "Apex Tunnel",
    biome: "Industrial",
    pic: 6,
    time: "Night",
    weather: "Clear",
  },
  {
    name: "North Circuit",
    biome: "Circuit",
    pic: 3,
    time: "Day",
    weather: "Cloudy",
  },
];
export type EventsProps = { onBack: () => void; onStart: (race: Race) => void };
export function EventsOverlay({ onBack, onStart }: EventsProps) {
  const [mode, setMode] = useState<Race["mode"]>(modes[0]);
  const [routes, setRoutes] = useState(tracks);
  const [selected, pick] = useState(0);
  const [edit, show] = useState(false);
  const route = routes[selected];
  return (
    <section className="cm layer events" aria-label="Track select">
      <header>
        <Back go={onBack} />
        <div className="row glass tabs">
          {modes.map((m) => (
            <Button
              name={m}
              key={m}
              active={m === mode}
              click={() => setMode(m)}
            >
              {m}
            </Button>
          ))}
        </div>
      </header>
      <div className="tracks">
        {routes.map((r, i) => {
          const Light = icons[r.time],
            Sky = { Clear: Sun, Rain: CloudRain, Cloudy: Cloud }[r.weather];
          function change(part: Partial<typeof r>) {
            setRoutes(routes.map((t) => (t === r ? { ...t, ...part } : t)));
          }
          return (
            <article
              key={r.name}
              className={selected === i ? "chosen" : ""}
              style={{
                backgroundImage: `linear-gradient(transparent 20%,#09090afa 87%),url(/road${r.pic}.jpg)`,
              }}
            >
              <Button
                name={r.name}
                css="track"
                active={i === selected}
                click={() => {
                  pick(i);
                  show(false);
                }}
              >
                <small className="glass">{r.biome}</small>
                <strong>{r.name}</strong>
              </Button>
              {edit && i === selected ? (
                <div className="conditions row">
                  <Button
                    name="Change time"
                    click={() => change({ time: next(times, r.time) })}
                  >
                    <Light />
                    {r.time}
                  </Button>
                  <Button
                    name="Change weather"
                    click={() => change({ weather: next(weather, r.weather) })}
                  >
                    <Sky />
                    {r.weather}
                  </Button>
                </div>
              ) : (
                <span className="conditions row">
                  <Light />
                  {r.time} / {r.weather}
                </span>
              )}
              <Button
                name={`Customize time / weather: ${r.name}`}
                css="tune"
                click={() => {
                  pick(i);
                  show(selected !== i || !edit);
                }}
              >
                {edit && selected === i ? (
                  <>
                    <Check /> Done
                  </>
                ) : (
                  <>
                    <SlidersHorizontal /> Customize time / weather
                  </>
                )}
              </Button>
            </article>
          );
        })}
      </div>
      <footer>
        <Action
          icon={<Flag />}
          label="Start Race"
          click={() =>
            onStart({
              mode,
              track: route.name,
              time: route.time,
              weather: route.weather,
            })
          }
        />
      </footer>
    </section>
  );
}

export type SettingsProps = {
  value: Preferences;
  onChange: (value: Preferences) => void;
  onClose: () => void;
};
export function SettingsModal({
  value: v,
  onChange: set,
  onClose,
}: SettingsProps) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div
      className="cm shade"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="glass drawer"
      >
        <header>
          <h2>Settings</h2>
          <button
            aria-label="Close"
            className="round glass"
            autoFocus
            onClick={onClose}
          >
            <X />
          </button>
        </header>
        {(["graphics", "controls"] as const).map((k) => (
          <div className="setting" key={k}>
            {k === "graphics" ? "Graphics preset" : "Controls"}
            <div className="glass tabs row">
              {(k === "graphics"
                ? ["Low", "Medium", "High"]
                : ["Touch", "Tilt"]
              ).map((x) => (
                <Button
                  name={x}
                  key={x}
                  active={x === v[k]}
                  click={() => set({ ...v, [k]: x })}
                >
                  {x}
                </Button>
              ))}
            </div>
          </div>
        ))}
        {(["master", "engine", "sfx"] as const).map((k) => (
          <label key={k} className="setting">
            {k}
            <input
              type="range"
              aria-label={k}
              value={v[k]}
              onChange={(e) => set({ ...v, [k]: +e.target.value })}
            />
            <output>{v[k]}</output>
          </label>
        ))}
      </section>
    </div>
  );
}

const initialCars: Car[] = [
  {
    name: "McLaren 720S",
    id: "mclaren",
    room: "studio",
    price: 0,
    owned: true,
    grade: "S",
    rating: 892,
    stats: [90, 86, 78],
    level: 0,
    paint: 0,
  },
  {
    name: "911 GT3 RS",
    id: "porsche",
    room: "gt3",
    price: 75000,
    owned: false,
    grade: "S",
    rating: 884,
    stats: [82, 87, 91],
    level: 0,
    paint: 0,
  },
  {
    name: "F8 Tributo",
    id: "ferrari",
    room: "f8",
    price: 98000,
    owned: false,
    grade: "S",
    rating: 888,
    stats: [89, 89, 81],
    level: 0,
    paint: 0,
  },
];
export default function MenuPreview() {
  const [screen, go] = useState<Screen>("Lobby"),
    [time, light] = useState<Time>("Sunset"),
    [muted, mute] = useState(false),
    [night, darken] = useState(false),
    [index, browse] = useState(0),
    [selected, select] = useState(0),
    [cars, update] = useState(initialCars),
    [credits, spend] = useState(128450),
    [ready, loaded] = useState(""),
    [race, start] = useState<Race | null>(null);
  const [prefs, save] = useState<Preferences>({
    graphics: "High",
    controls: "Touch",
    master: 80,
    engine: 90,
    sfx: 65,
  });
  const garage = screen === "Garage",
    car = cars[garage ? index : selected],
    image = garage ? car.room : car.id;
  function change(part: Partial<Car>) {
    update(cars.map((c) => (c === car ? { ...c, ...part } : c)));
  }
  function navigate(s: Screen) {
    start(null);
    if (s === "Garage") browse(selected);
    go(s);
  }
  const home = () => navigate("Lobby");
  const lighting = garage ? (night ? "Night" : "Day") : time;
  return (
    <main className="cm preview fixed inset-0 overflow-hidden bg-zinc-950 text-white">
      <MenuSkin />
      <img
        alt=""
        key={image}
        src={`/${image}.jpg`}
        onLoad={() => loaded(image)}
        className="scene"
        style={{
          filter: `hue-rotate(${[0, 32, 190, 73, 264][car.paint]}deg) ${lighting === "Night" ? "brightness(.45) contrast(1.2)" : lighting === "Day" ? "saturate(.87) brightness(1.06)" : "saturate(1.12)"}`,
        }}
      />
      <div className={"wash " + lighting} />
      {(screen === "Lobby" || screen === "Settings") && (
        <LobbyOverlay
          car={car}
          time={time}
          muted={muted}
          rank={24}
          credits={credits}
          onTime={light}
          onMute={() => mute(!muted)}
          onGarage={() => navigate("Garage")}
          onSettings={() => go("Settings")}
          onRace={() => go("Events")}
        />
      )}
      {garage && (
        <GarageOverlay
          car={car}
          credits={credits}
          night={night}
          loading={ready !== image}
          onBack={home}
          onStep={(d) => browse((index + d + cars.length) % cars.length)}
          onLight={() => darken(!night)}
          onPaint={(paint) => change({ paint })}
          onUpgrade={() => {
            spend(credits - 5000);
            change({ level: car.level + 1 });
          }}
          onBuy={() => {
            spend(credits - car.price);
            change({ owned: true });
          }}
          onSelect={() => {
            select(index);
            home();
          }}
        />
      )}
      {screen === "Events" && <EventsOverlay onBack={home} onStart={start} />}
      {screen === "Settings" && (
        <SettingsModal value={prefs} onChange={save} onClose={home} />
      )}
      {race && (
        <div
          className="cm shade briefing"
          style={{
            backgroundImage: `linear-gradient(#09090a55,#09090aec), url(/road${tracks.find((r) => r.name === race.track)?.pic}.jpg)`,
          }}
        >
          <span>
            {race.mode} • {race.time} / {race.weather}
          </span>
          <h1>{race.track}</h1>
          <Action label="Return to lobby" click={home} icon={<RotateCcw />} />
        </div>
      )}
      <nav aria-label="Preview screens" className="switch row">
        {(["Lobby", "Garage", "Events", "Settings"] as const).map((s) => (
          <Button
            key={s}
            active={screen === s && !race}
            name={`Preview ${s}`}
            click={() => navigate(s)}
          >
            <i />
          </Button>
        ))}
      </nav>
    </main>
  );
}

export function MenuSkin() {
  return <style>{styles}</style>;
}
const styles = `
.cm{--o:#f97316;--u:min(1vw,1.95dvh);--x:max(4vw,env(safe-area-inset-left));--r:max(4vw,env(safe-area-inset-right));--y:max(5.4dvh,env(safe-area-inset-top));--bottom:max(8dvh,env(safe-area-inset-bottom));--tap:clamp(44px,4.2 * var(--u),72px);font:700 clamp(12px,1.12 * var(--u),22px)/1 'Barlow',sans-serif;text-transform:uppercase;color:white;letter-spacing:.035em;user-select:none}
.cm button{cursor:pointer;text-transform:uppercase;display:flex;align-items:center;justify-content:center;gap:.55em;transition:background-color .16s,filter .16s,scale .16s;touch-action:manipulation}.cm button:hover{filter:brightness(1.16)}.cm button:active{scale:.95}.cm button:focus-visible{outline:3px solid white;outline-offset:3px}.cm button:disabled{opacity:.62;cursor:not-allowed}.cm svg{width:1.35em;height:1.35em;stroke-width:2.2;flex:none}.cm .row,.cm header,.cm footer,.cm .arrows{display:flex;align-items:center;gap:1.1em}.cm header,.cm footer,.cm .arrows{justify-content:space-between}.cm .scene,.cm .wash,.cm.layer,.cm.shade{position:absolute;inset:0;width:100%;height:100%}.cm .scene{object-fit:cover;transition:filter .4s}.cm .wash{background:linear-gradient(#15100c6b,transparent 23%,transparent 62%,#090807a8 90%,#070707ed)}.cm .wash.Night{background-color:#0033805c}.cm.layer{padding:var(--y) var(--r) var(--bottom) var(--x);display:flex;flex-direction:column;justify-content:space-between;pointer-events:none}.cm.layer button,.cm .tracks{pointer-events:auto}.cm .glass{background:rgb(9 9 11/.68);backdrop-filter:blur(13px);border:1px solid #ffffff24;border-radius:99px;box-shadow:0 3px 12px #0001}.cm button.glass:hover{background-color:#242424dc}.cm .round{width:var(--tap);height:var(--tap);font-size:clamp(15px,1.38 * var(--u),26px)}.cm .tools{gap:clamp(6px,.85vw,20px)}.cm .light{color:#ff9a43}.cm .brandrow{gap:2.5vw}.cm .brand{display:flex;align-items:center;gap:.4em;font:900 italic clamp(23px,2.72 * var(--u),56px)/.85 'Barlow Condensed',sans-serif;letter-spacing:-.025em;filter:drop-shadow(0 2px 6px #0004)}.cm .brand strong{font-weight:900}.cm .brand span{color:var(--o)}.cm .brand i{width:.23em;height:.8em;transform:skew(-23deg);background:var(--o);box-shadow:.32em 0 var(--o),.64em 0 var(--o);margin:0 .6em 0 .17em}.cm .wallet,.cm .credit,.cm .rank{display:flex;align-items:center;gap:.55em;letter-spacing:.015em}.cm .wallet{height:calc(var(--tap)*.86);padding:0 1.2em;gap:1em;font-size:clamp(13px,1.24 * var(--u),26px)}.cm .wallet em{width:1px;height:1.2em;background:#ffffff3d}.cm .rank svg{color:var(--o);stroke-width:3}.cm .rank{gap:.25em}.cm .credit b{background:#ffc14b;border:2px solid #ffda85;color:#64390c;display:grid;place-content:center;border-radius:50%;width:1.48em;height:1.48em;font:italic 900 .86em Barlow}
.cm h1,.cm h2,.cm .track strong,.cm .action{font:800 italic clamp(36px,4.65 * var(--u),110px)/.95 'Barlow Condensed',sans-serif;letter-spacing:-.02em}.cm h1,.cm h2{text-shadow:0 2px 14px #0007}.cm h2{font-size:clamp(25px,2.8 * var(--u),64px)}.cm footer{align-items:flex-end}.cm .vehicle{display:flex;flex-direction:column;gap:.68em}.cm .badge{align-self:flex-start;display:flex;align-items:center;font:900 italic 1.06em Barlow;transform:skew(-10deg);background:#141416c7;border-radius:4px;overflow:hidden;border:1px solid #ffffff40}.cm .badge b,.cm .badge span{padding:.1em .62em}.cm .badge b{background:var(--o);color:#131313;font-weight:900}.cm .action{min-width:19vw;height:clamp(56px,6.55 * var(--u),136px);font-size:clamp(26px,2.85 * var(--u),62px);letter-spacing:.012em;transform:skew(-10deg);border-radius:clamp(8px,.86vw,20px);padding:0 1em;box-shadow:0 6px 18px #0003}.cm .action span{display:flex;align-items:center;gap:.48em;transform:skew(10deg)}.cm .action svg{width:.86em;height:.86em}.cm .action.glass{background:#141416ac;min-width:16vw;font-size:clamp(21px,2.2 * var(--u),48px);border-color:#ffffff47}.cm .primary{background:#fb781e;color:#100f0e}.cm .dock{gap:1.35vw;margin-right:.5vw}.cm .switch{position:absolute;bottom:max(.6dvh,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);gap:0}.cm .switch button{width:clamp(28px,2.6vw,46px);height:clamp(30px,5dvh,50px)}.cm .switch i{height:6px;width:6px;border-radius:30px;background:#fff7;box-shadow:0 1px 6px #0006}.cm .switch button[aria-pressed=true] i,.cm .switch button:hover i{background:var(--o);width:70%}
.cm .back{height:var(--tap);padding:0 1.45em 0 .95em}.cm.garage{background:linear-gradient(#0006,transparent 30%,transparent 46%,#000a 85%,#000d)}.cm .arrows{position:absolute;top:45%;left:var(--x);right:var(--r)}.cm .arrows svg{width:1.7em;height:1.7em}.cm .loading{position:absolute;top:24%;left:50%;transform:translateX(-50%);padding:1em 2em}.cm .stats{width:26vw;display:grid;gap:1em}.cm .stats div{display:flex;align-items:center;justify-content:space-between}.cm meter{width:60%;height:7px;appearance:none;background:#ffffff38;border-radius:6px}.cm meter::-webkit-meter-bar{background:none;border:none}.cm meter::-webkit-meter-optimum-value{background:var(--o)}.cm meter::-moz-meter-bar{background:var(--o)}.cm .custom{display:grid;justify-items:end;gap:.8em}.cm .tabs,.cm .palette{gap:0;padding:3px}.cm .tabs button,.cm .upgrade{height:calc(var(--tap) - 6px);padding:0 1.5em;border-radius:90px}.cm .tabs button[aria-pressed=true]{background:var(--o);color:black}.cm .palette button{width:calc(var(--tap)*.86);height:calc(var(--tap) - 6px)}.cm .palette i{width:60%;aspect-ratio:1;border-radius:50%}.cm .palette [aria-pressed=true] i{outline:2px solid white;outline-offset:2px}.cm .custom .action,.cm.events .action,.cm.briefing .action{font-size:clamp(20px,2vw,44px);height:calc(var(--tap)*1.12);min-width:13vw}
.cm.events{background:#08090acc;backdrop-filter:blur(12px)}.cm.events footer{justify-content:flex-end}.cm .tracks{display:flex;overflow:auto;scroll-snap-type:x mandatory;gap:1.6vw;scrollbar-width:thin;scrollbar-color:var(--o) transparent;padding-bottom:1dvh}.cm article{flex:none;width:28vw;height:50dvh;scroll-snap-align:start;border:2px solid #ffffff24;overflow:hidden;border-radius:1em;background-size:cover;background-position:center;display:flex;flex-direction:column}.cm article.chosen{border-color:var(--o)}.cm button.track{flex:1;align-items:start;flex-direction:column;justify-content:space-between;padding:1em 1em 0}.cm .track small{padding:.6em 1em}.cm .track strong{font-size:clamp(24px,3vw,72px);text-shadow:0 2px 6px #000}.cm .conditions,.cm .tune{height:var(--tap);padding:0 1em;gap:.55em;font-size:.9em}.cm .tune{border-top:1px solid #ffffff26;color:#ff9b55}.cm .conditions button{background:#fff2;padding:.65em;border-radius:2em}.cm.shade{background:#07070880;display:flex;align-items:center;justify-content:flex-end;padding:var(--y) var(--r) var(--bottom) var(--x)}.cm .drawer{width:min(100%,max(400px,34vw));max-height:100%;overflow:auto;background:#0c0c0ee8;border-radius:1.5em;padding:1.6em;display:grid;gap:1.3em}.cm .setting{display:flex;gap:1em;justify-content:space-between;align-items:center;height:var(--tap)}.cm .setting .tabs button{padding:0 1em}.cm .setting input{width:52%;accent-color:var(--o);margin-left:auto;height:100%;cursor:pointer}.cm output{width:2em;text-align:right}.cm.briefing{justify-content:center;flex-direction:column;gap:1.5em;background-size:cover;background-position:center}
@media(max-height:500px){.cm{--y:max(4dvh,env(safe-area-inset-top));--bottom:max(7dvh,env(safe-area-inset-bottom))}.cm .drawer{gap:1dvh;padding:1em}.cm .custom{gap:.4em}.cm .tracks{scrollbar-width:none}.cm article{width:32vw;height:53dvh}.cm .tune{font-size:10px}.cm .scene{object-position:50% 50%}.cm .switch{bottom:0}.cm .tabs button{padding:0 1em}}
@media(max-aspect-ratio:3/2){.cm article{width:38vw}.cm .action{padding:0 .7em}}
@media(orientation:portrait){.cm.preview:after{content:'↻   Rotate to landscape';position:absolute;inset:0;display:grid;place-items:center;background:#101012;font:italic 800 7vw 'Barlow Condensed'}}
`;
// Integration notes:
// Mount MenuSkin once, then a controlled overlay in a positioned parent above your Three.js canvas.
// Feed the garage loader's state to loading; onStep stays enabled while models stream.
// Bind onPaint/onLight/onTime to scene materials and lights, Preferences to your renderer/audio/input,
// and onStart to your race loader. MenuPreview uses local state and /public photos, not a game engine.
