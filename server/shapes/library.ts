/**
 * MATCHY MATCHY — curated, verified shape-pair library (version 2: "easy to recognise").
 *
 * Every entry is ONE pair: [shapeA, shapeB]. Each shape identity (normalised name)
 * may appear in exactly one pair. `validateLibrary()` enforces this at boot and in tests;
 * the database enforces it again via the `shape_pair_members` primary key.
 *
 * Icons are Lucide icon names (PascalCase). Version 2 rules:
 *  - every shape has its OWN clear icon (no text-only cards, no half-shapes);
 *  - no icon is used twice, and look-alike icons are not used together
 *    (e.g. only one drink cup, no "cloud with bolt" next to a "bolt");
 *  - the relationship is everyday and universal (Lock–Key, Dog–Bone, Rain–Umbrella).
 *
 * Retired in v2 (switched off in the database by migration 002, never deleted, so past
 * games and results stay intact): the Abstract, Visual-halves and Conversation-starter
 * categories, and pairs players found unclear (Ping–Pong, Elevator–Pitch, Bee drawn as a bug…).
 *
 * Requested examples without a clear icon in the icon set, replaced by the nearest clear pair:
 *  Cup+Saucer, Needle+Thread, Toothbrush+Toothpaste → not included; Plug+Socket → Plug+Electricity.
 */

export type RawShape = [name: string, icon: string | null];
export type RawPair = [category: CategoryId, a: RawShape, b: RawShape];

export const CATEGORIES = {
  objects: { name: 'Everyday Objects', icon: 'Package' },
  food: { name: 'Food & Drinks', icon: 'Utensils' },
  animals: { name: 'Animals', icon: 'PawPrint' },
  weather: { name: 'Nature & Weather', icon: 'CloudSun' },
  people: { name: 'People & Roles', icon: 'Users' },
  fun: { name: 'Fun & Entertainment', icon: 'PartyPopper' },
  travel: { name: 'Travel & Transport', icon: 'Plane' },
  workplace: { name: 'Workplace', icon: 'Briefcase' },
  home: { name: 'Home Items', icon: 'House' },
} as const;
export type CategoryId = keyof typeof CATEGORIES;

/** Categories from version 1 that are no longer dealt. Kept only so old pairs display a name in the admin. */
export const RETIRED_CATEGORIES: Record<string, { name: string; icon: string }> = {
  abstract: { name: 'Abstract/Fun Matches (retired)', icon: 'Sparkles' },
  visual: { name: 'Visual Shape Matches (retired)', icon: 'Shapes' },
  starters: { name: 'Funny Conversation Starters (retired)', icon: 'MessageCircle' },
};

export const LIBRARY: RawPair[] = [
  // Everyday Objects
  ['objects', ['Lock', 'Lock'], ['Key', 'KeyRound']],
  ['objects', ['Pen', 'PenLine'], ['Paper', 'FileText']],
  ['objects', ['Envelope', 'Mail'], ['Mailbox', 'Mailbox']],
  ['objects', ['Battery', 'Battery'], ['Flashlight', 'Flashlight']],
  ['objects', ['Phone', 'Smartphone'], ['Charger', 'Cable']],
  ['objects', ['Plug', 'Plug'], ['Electricity', 'Zap']],
  ['objects', ['Camera', 'Camera'], ['Photo', 'Image']],
  ['objects', ['Piggy Bank', 'PiggyBank'], ['Coins', 'Coins']],
  ['objects', ['Book', 'BookOpen'], ['Bookmark', 'Bookmark']],
  ['objects', ['Lamp', 'LampDesk'], ['Light Bulb', 'Lightbulb']],
  ['objects', ['Paintbrush', 'Paintbrush'], ['Paint Palette', 'Palette']],

  // Food & Drinks
  ['food', ['Coffee', 'Coffee'], ['Donut', 'Donut']],
  ['food', ['Milk', 'Milk'], ['Cookie', 'Cookie']],
  ['food', ['Cake', 'Cake'], ['Gift', 'Gift']],
  ['food', ['Apple', 'Apple'], ['Worm', 'Worm']],
  ['food', ['Lemon', 'Citrus'], ['Lemonade', 'GlassWater']],

  // Animals
  ['animals', ['Dog', 'Dog'], ['Bone', 'Bone']],
  ['animals', ['Cat', 'Cat'], ['Fish', 'Fish']],
  ['animals', ['Rabbit', 'Rabbit'], ['Carrot', 'Carrot']],
  ['animals', ['Bird', 'Bird'], ['Egg', 'Egg']],
  ['animals', ['Squirrel', 'Squirrel'], ['Acorn', 'Nut']],

  // Nature & Weather
  ['weather', ['Rain', 'CloudRain'], ['Umbrella', 'Umbrella']],
  ['weather', ['Sun', 'Sun'], ['Moon', 'Moon']],
  ['weather', ['Star', 'Star'], ['Telescope', 'Telescope']],
  ['weather', ['Mountain', 'MountainSnow'], ['Flag', 'Flag']],
  ['weather', ['Tree', 'TreeDeciduous'], ['Leaf', 'Leaf']],
  ['weather', ['Seedling', 'Sprout'], ['Water', 'Droplets']],

  // People & Roles
  ['people', ['Doctor', 'Stethoscope'], ['Medicine', 'Pill']],
  ['people', ['Teacher', 'Presentation'], ['Student', 'GraduationCap']],
  ['people', ['Chef', 'ChefHat'], ['Waiter', 'ConciergeBell']],
  ['people', ['Detective', 'Search'], ['Fingerprint', 'FingerprintPattern']],
  ['people', ['Firefighter', 'FireExtinguisher'], ['Fire Truck', 'Truck']],
  ['people', ['Pirate', 'Skull'], ['Treasure', 'Gem']],
  ['people', ['Builder', 'HardHat'], ['Bricks', 'BrickWall']],
  ['people', ['Farmer', 'Tractor'], ['Wheat', 'Wheat']],
  ['people', ['Judge', 'Gavel'], ['Scales', 'Scale']],

  // Fun & Entertainment
  ['fun', ['Guitar', 'Guitar'], ['Drums', 'Drum']],
  ['fun', ['Headphones', 'Headphones'], ['Music', 'EighthNotes']],
  ['fun', ['Microphone', 'Mic'], ['Speaker', 'Speaker']],
  ['fun', ['Trophy', 'Trophy'], ['Medal', 'Medal']],
  ['fun', ['Popcorn', 'Popcorn'], ['Movie Ticket', 'Ticket']],
  ['fun', ['Balloon', 'Balloon'], ['Party Popper', 'PartyPopper']],

  // Travel & Transport
  ['travel', ['Airplane', 'Plane'], ['Suitcase', 'Luggage']],
  ['travel', ['Train', 'TrainFront'], ['Tracks', 'TrainTrack']],
  ['travel', ['Boat', 'Sailboat'], ['Anchor', 'Anchor']],
  ['travel', ['Map', 'Map'], ['Compass', 'Compass']],
  ['travel', ['Car', 'CarFront'], ['Gas Pump', 'Fuel']],
  ['travel', ['Bus', 'BusFront'], ['Bus Stop', 'Signpost']],
  ['travel', ['Tent', 'Tent'], ['Campfire', 'FlameKindling']],
  ['travel', ['Rocket', 'Rocket'], ['Planet', 'Orbit']],

  // Workplace
  ['workplace', ['Laptop', 'Laptop'], ['Wi-Fi', 'Wifi']],
  ['workplace', ['Keyboard', 'Keyboard'], ['Computer Mouse', 'Mouse']],
  ['workplace', ['Handshake', 'Handshake'], ['Contract', 'Signature']],
  ['workplace', ['Sticky Note', 'StickyNote'], ['Push Pin', 'Pin']],
  ['workplace', ['Briefcase', 'Briefcase'], ['Office', 'Building']],

  // Home Items
  ['home', ['Bed', 'BedDouble'], ['Alarm Clock', 'AlarmClock']],
  ['home', ['TV', 'Tv'], ['Sofa', 'Sofa']],
  ['home', ['Washing Machine', 'WashingMachine'], ['Shirt', 'Shirt']],
  ['home', ['Door', 'DoorClosed'], ['Doorbell', 'BellRing']],
  ['home', ['Fridge', 'Refrigerator'], ['Magnet', 'Magnet']],
  ['home', ['Shower', 'ShowerHead'], ['Towel', 'TowelRack']],
];
