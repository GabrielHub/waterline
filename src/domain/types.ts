/** The saved description of one aquarium. Everything the planner, advisor and simulator need. Metric units. */

export type Experience = "new" | "some" | "seasoned";
export type LightLevel = "low" | "medium" | "high";
export type PlantLevel = "none" | "light" | "moderate" | "heavy";
export type FilterStrength = "standard" | "heavy" | "very-heavy";
export type StockingMethod = "bioload" | "inch-per-gallon" | "cm-per-litre";

export interface TankSpec {
  shape: "rectangle" | "cube";
  /** Inside dimensions, cm. X, Z, Y. */
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  /** Gap between the rim and the water, cm. */
  waterGapCm: number;
  glass: "standard" | "low-iron" | "acrylic";
  frame: "rimless" | "black" | "brass" | "oak";
  lid: boolean;
}

/** Values of the plan's water that a test can replace. */
export type WaterValue = "ph" | "gh" | "kh";

export interface WaterSpec {
  tempC: number;
  ph: number;
  /** degrees */
  gh: number;
  kh: number;
  /** ppm nitrate in the tap water. */
  tapNitrate: number;
  tapTreatment: "chlorine" | "chloramine" | "none" | "unknown";
  /** Did the user measure these, or are they estimates? One word for all of them, see `measured`. */
  source: "measured" | "estimated";
  /** The values that were measured. The rest are estimates. Absent in designs from before it existed. */
  measured?: WaterValue[];
  /** What the plan held for a value before the first test of it took over. Deleting that test brings it back. */
  beforeTests?: Partial<Record<WaterValue, { value: number; measured: boolean }>>;
}

export interface WaterTest {
  id: string;
  at: string;
  tempC?: number;
  ph?: number;
  ammonia?: number;
  nitrite?: number;
  nitrate?: number;
  gh?: number;
  kh?: number;
  note?: string;
}

/** What a note in the diary is about. "note" is anything else. */
export type DiaryKind = "note" | "death" | "arrival" | "treatment" | "algae";

/** Something the owner wrote down about the tank. */
export interface DiaryNote {
  id: string;
  at: string;
  kind: DiaryKind;
  text: string;
}

export interface Livestock {
  speciesId: string;
  count: number;
  variety?: string;
  addedAt?: string;
}
export interface Planting {
  plantId: string;
  count: number;
}

export interface PlacedItem {
  id: string;
  kind: "plant" | "hardscape" | "decor" | "equipment";
  /** Asset id inside public/assets/<kind folder>/index.json */
  asset: string;
  /** The plant it stands for. Several plants can share one model. */
  plantId?: string;
  /** Tank space, metres. Origin is the centre of the tank floor, +Z faces the viewer. y is height above the substrate surface. */
  x: number;
  y: number;
  z: number;
  /** Radians. */
  rotY: number;
  tiltX: number;
  tiltZ: number;
  scale: number;
  seed: number;
}

export interface SceneSpec {
  roomId: string;
  time: "day" | "evening" | "night";
  stand: { style: "cabinet" | "antique" | "frame" | "plinth"; material: string; accent: string };
  background: {
    type: "clear" | "black" | "white" | "frosted" | "blue-gradient" | "material";
    material?: string;
  };
  substrate: {
    asset: string;
    frontCm: number;
    backCm: number;
    /** 32 x 16 heights in cm added to the slope; empty when untouched. */ sculpt: number[];
  };
  lamp: {
    style: "slim" | "wood" | "pendant-brass" | "pendant-black";
    intensity: number;
    kelvin: number;
  };
  /** 0 clear .. 1 dark tea */
  tannins: number;
  items: PlacedItem[];
}

export interface EquipmentSpec {
  filterId: string | null;
  filterType: "sponge" | "hob" | "internal" | "canister" | "matten" | "sump" | "none";
  /** Tank volumes per hour. */
  turnover: number;
  filterStrength: FilterStrength;
  heater: boolean;
  /** Rated power of the heater in the tank, W. Absent until the owner enters it. */
  heaterWatts?: number;
  airStone: boolean;
  co2: "none" | "liquid" | "injected";
  lightLevel: LightLevel;
  lightHours: number;
}

export interface Goals {
  experience: Experience;
  /** 1 calm .. 5 lively */
  activity: number;
  minutesPerWeek: number;
  budgetUsd: number;
  monthlyUsd: number;
  style: "nature" | "iwagumi" | "dutch" | "jungle" | "biotope" | "classical" | "bare";
  interests: string[];
  room: "living" | "bedroom" | "office" | "kids" | "other";
}

export interface HomeCosts {
  /** Ids of budget lines the owner already has, for example "tank". */
  owned: string[];
  /** Coldest the room gets in winter, degrees C. Sizes the heater and its running cost. */
  roomTempC: number;
  /** USD */
  pricePerKwh: number;
  /** Equipment record of the starter kit that the tank, filter, light and heater are bought as. */
  kit?: string;
}

export interface TankDesign {
  version: 1;
  id: string;
  name: string;
  status: "planning" | "cycling" | "running";
  startedAt: string | null;
  updatedAt: string;
  tank: TankSpec;
  water: WaterSpec;
  substrateId: string;
  equipment: EquipmentSpec;
  plantLevel: PlantLevel;
  livestock: Livestock[];
  plants: Planting[];
  goals: Goals;
  scene: SceneSpec;
  tests: WaterTest[];
  /** ISO dates of completed jobs by task id. */
  tasksDone: Record<string, string>;
  stockingMethod: StockingMethod;
  /** What the running costs depend on. Absent until the owner changes something on the plan page. */
  costs?: HomeCosts;
  /** Cautions about animals that the owner keeps together anyway: src/domain/toFix.ts. */
  watching?: Watched[];
  /** What the owner wrote down, in no fixed order: src/domain/diary.ts. Private, so a share code leaves it out. */
  diary?: DiaryNote[];
}

export type Severity = "stop" | "warn" | "note";
/** An issue as it was when the owner chose to keep the animals and watch them. */
export type Watched = Pick<Issue, "id" | "severity">;
export interface Issue {
  /** Stable key, for example "temp-overlap:neon-tetra:goldfish-common". */
  id: string;
  severity: Severity;
  /** One short sentence that names the animals and the problem. */
  title: string;
  /** Why, with numbers. */
  detail: string;
  /** What to do instead. */
  fix?: string;
  speciesIds: string[];
  topic:
    | "temperature"
    | "ph"
    | "hardness"
    | "space"
    | "group"
    | "aggression"
    | "predation"
    | "nipping"
    | "plants"
    | "invertebrates"
    | "bioload"
    | "flow"
    | "substrate"
    | "cover"
    | "level"
    | "legal"
    | "cycle"
    | "equipment";
}

export interface Preferences {
  volume: "L" | "gal";
  length: "cm" | "in";
  temp: "C" | "F";
  currency: "USD";
}
