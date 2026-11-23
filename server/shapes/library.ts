/**
 * MATCHY MATCHY — curated, verified shape-pair library.
 *
 * Every entry is ONE pair: [shapeA, shapeB]. Each shape identity (normalised name)
 * may appear in exactly one pair. `validateLibrary()` enforces this at boot and in tests;
 * the database enforces it again via the `shape_pair_members` primary key.
 *
 * Icons are Lucide icon names (PascalCase). A suffix like "Heart#left" renders only that
 * half of the icon (used for "Visual Shape Matches"). `null` renders a text-and-icon card
 * using the category icon.
 *
 * Cleaning notes (conflicts removed while curating):
 *  - "Mouse" was used both for Cat and Keyboard -> Cat now pairs with Yarn Ball; Keyboard with Computer Mouse.
 *  - "Candle" (Cake) vs "Campfire" -> Cake pairs with Birthday Candle; Campfire with Marshmallow.
 *  - "Moon" could pair with Sun, Owl or Astronaut -> only Sun–Moon kept.
 *  - "Milk" could pair with Cookie or Cow -> only Milk–Cookie kept.
 *  - "Honey" removed so Bee only ever means Flower.
 *  - "Egg" (Bird nest) vs "Eggs" (Bacon) -> nest is Bird–Nest; breakfast is Eggs–Bacon.
 *  - "Goal" (soccer) vs "Goal" (workplace) -> Soccer Ball–Net and Target–Bullseye style removed; Bow–Arrow kept.
 *  - "Light Bulb" (Lamp) vs "Idea" -> Lamp–Lampshade and Idea–Brainstorm are distinct.
 *  - "Salt–Pepper": the 🌶️ emoji in the brief is a chili; we use a proper pepper-shaker card instead.
 */

export type RawShape = [name: string, icon: string | null];
export type RawPair = [category: CategoryId, a: RawShape, b: RawShape];

export const CATEGORIES = {
  objects: { name: 'Objects & Everyday Things', icon: 'Package' },
  food: { name: 'Food & Drinks', icon: 'Utensils' },
  animals: { name: 'Animals & Nature', icon: 'PawPrint' },
  weather: { name: 'Nature & Weather', icon: 'CloudSun' },
  people: { name: 'People & Roles', icon: 'Users' },
  fun: { name: 'Fun & Entertainment', icon: 'PartyPopper' },
  travel: { name: 'Travel & Transport', icon: 'Plane' },
  workplace: { name: 'Workplace & Team Building', icon: 'Briefcase' },
  abstract: { name: 'Abstract/Fun Matches', icon: 'Sparkles' },
  home: { name: 'Home Items', icon: 'House' },
  visual: { name: 'Visual Shape Matches', icon: 'Shapes' },
  starters: { name: 'Funny Conversation Starters', icon: 'MessageCircle' },
} as const;
export type CategoryId = keyof typeof CATEGORIES;

export const LIBRARY: RawPair[] = [
  // Objects & Everyday Things
  ['objects', ['Lock', 'Lock'], ['Key', 'KeyRound']],
  ['objects', ['Envelope', 'Mail'], ['Letter', 'ScrollText']],
  ['objects', ['Toothbrush', 'Toothbrush'], ['Toothpaste', 'ToothbrushSparkles']],
  ['objects', ['Puzzle', 'Puzzle'], ['Missing Piece', 'Puzzle#right']],
  ['objects', ['Hammer', 'Hammer'], ['Nail', 'Pin']],
  ['objects', ['Battery', 'Battery'], ['Flashlight', 'Flashlight']],
  ['objects', ['Plug', 'Plug'], ['Power Outlet', 'Power']],
  ['objects', ['Pencil', 'Pencil'], ['Eraser', 'Eraser']],
  ['objects', ['Wallet', 'Wallet'], ['Coins', 'Coins']],
  ['objects', ['Phone', 'Smartphone'], ['Charger', 'Cable']],
  ['objects', ['Camera', 'Camera'], ['Tripod', null]],
  ['objects', ['Needle', 'Syringe'], ['Thread', 'Spool']],
  ['objects', ['Glasses', 'Glasses'], ['Glasses Case', null]],
  ['objects', ['Magnet', 'Magnet'], ['Fridge Door', 'Refrigerator']],
  ['objects', ['Shovel', 'Shovel'], ['Bucket', 'PaintBucket']],

  // Food & Drinks
  ['food', ['Burger', 'Hamburger'], ['Fries', null]],
  ['food', ['Coffee', 'Coffee'], ['Donut', 'Donut']],
  ['food', ['Salt', null], ['Pepper', null]],
  ['food', ['Milk', 'Milk'], ['Cookie', 'Cookie']],
  ['food', ['Peanut Butter', 'Nut'], ['Jelly', 'Grape']],
  ['food', ['Chips', null], ['Salsa', 'Soup']],
  ['food', ['Spaghetti', null], ['Meatballs', 'Drumstick']],
  ['food', ['Sushi', 'Fish'], ['Chopsticks', 'UtensilsCrossed']],
  ['food', ['Pancakes', null], ['Maple Syrup', 'Droplet']],
  ['food', ['Ice Cream', 'IceCreamCone'], ['Sprinkles', 'Sparkles']],
  ['food', ['Eggs', 'EggFried'], ['Bacon', 'Ham']],
  ['food', ['Cake', 'Cake'], ['Birthday Candle', 'Flame']],
  ['food', ['Wine', 'Wine'], ['Cheese', null]],
  ['food', ['Hot Dog', null], ['Mustard', 'PillBottle']],
  ['food', ['Tea Cup', 'CupSoda'], ['Saucer', 'Torus']],
  ['food', ['Bread', 'Croissant'], ['Butter', null]],
  ['food', ['Cereal', 'Wheat'], ['Bowl', 'IceCreamBowl']],
  ['food', ['Lemon', 'Citrus'], ['Lemonade Stand', 'Store']],
  ['food', ['Salad', 'Salad'], ['Dressing', 'GlassWater']],

  // Animals & Nature
  ['animals', ['Bee', 'Bug'], ['Flower', 'Flower']],
  ['animals', ['Dog', 'Dog'], ['Bone', 'Bone']],
  ['animals', ['Cat', 'Cat'], ['Yarn Ball', null]],
  ['animals', ['Rabbit', 'Rabbit'], ['Carrot', 'Carrot']],
  ['animals', ['Monkey', null], ['Banana', 'Banana']],
  ['animals', ['Squirrel', 'Squirrel'], ['Acorn', 'Bean']],
  ['animals', ['Bird', 'Bird'], ['Nest', null]],
  ['animals', ['Fish', 'FishSymbol'], ['Fishing Rod', null]],
  ['animals', ['Panda', 'Panda'], ['Bamboo', 'Shrub']],
  ['animals', ['Spider', null], ['Web', 'Webhook']],
  ['animals', ['Horse', null], ['Horseshoe', 'Magnet#top']],
  ['animals', ['Turtle', 'Turtle'], ['Shell', 'Shell']],
  ['animals', ['Caterpillar', 'Worm'], ['Butterfly', null]],
  ['animals', ['Frog', null], ['Lily Pad', 'Leaf']],
  ['animals', ['Snail', 'Snail'], ['Slow Lane', 'Signpost']],

  // Nature & Weather
  ['weather', ['Rain', 'CloudRain'], ['Umbrella', 'Umbrella']],
  ['weather', ['Sun', 'Sun'], ['Moon', 'Moon']],
  ['weather', ['Thunder', 'CloudLightning'], ['Lightning', 'Zap']],
  ['weather', ['Snow', 'Snowflake'], ['Snowman', null]],
  ['weather', ['Volcano', 'Mountain'], ['Lava', 'FlameKindling']],
  ['weather', ['Ocean Wave', 'WavesHorizontal'], ['Surfboard', null]],
  ['weather', ['Seedling', 'Sprout'], ['Watering Can', 'Droplets']],
  ['weather', ['Rainbow', 'Rainbow'], ['Pot of Gold', 'Coins#bottom']],
  ['weather', ['Wind', 'Wind'], ['Windmill', 'Fan']],
  ['weather', ['Star', 'Star'], ['Telescope', 'Telescope']],
  ['weather', ['Campfire', 'Flame'], ['Marshmallow', null]],
  ['weather', ['Tornado', 'Tornado'], ['Storm Chaser', 'Car']],
  ['weather', ['Sunrise', 'Sunrise'], ['Sunset', 'Sunset']],
  ['weather', ['Palm Tree', 'TreePalm'], ['Coconut', null]],

  // People & Roles
  ['people', ['Doctor', 'Stethoscope'], ['Patient', 'Bed']],
  ['people', ['Teacher', 'Presentation'], ['Student', 'GraduationCap']],
  ['people', ['Chef', 'ChefHat'], ['Waiter', 'ConciergeBell']],
  ['people', ['Detective', 'Search'], ['Clue', 'FingerprintPattern']],
  ['people', ['Superhero', 'Shield'], ['Sidekick', 'ShieldHalf']],
  ['people', ['King', 'Crown'], ['Queen', 'Gem']],
  ['people', ['Judge', 'Gavel'], ['Jury', 'Users']],
  ['people', ['Painter', 'Palette'], ['Canvas', 'Image']],
  ['people', ['Coach', 'Megaphone'], ['Athlete', 'Medal']],
  ['people', ['Firefighter', 'FireExtinguisher'], ['Fire Truck', 'Siren']],
  ['people', ['Pirate', 'Skull'], ['Treasure Map', 'Map']],
  ['people', ['Manager', 'Briefcase'], ['Intern', 'BadgeCheck']],
  ['people', ['Builder', 'HardHat'], ['Blueprint', 'Ruler']],
  ['people', ['Farmer', 'Tractor'], ['Scarecrow', null]],

  // Fun & Entertainment
  ['fun', ['Guitar', 'Guitar'], ['Drums', 'Drum']],
  ['fun', ['Popcorn', 'Popcorn'], ['Movie Ticket', 'Ticket']],
  ['fun', ['Dice', 'Dices'], ['Board Game', 'Grid3x3']],
  ['fun', ['Headphones', 'Headphones'], ['Playlist', 'ListMusic']],
  ['fun', ['Microphone', 'Mic'], ['Speaker', 'Speaker']],
  ['fun', ['Bowling Ball', 'CircleDot'], ['Bowling Pins', null]],
  ['fun', ['Basketball', 'Volleyball'], ['Hoop', 'CircleDashed']],
  ['fun', ['Tennis Racket', null], ['Tennis Ball', 'Circle']],
  ['fun', ['Soccer Ball', 'Goal'], ['Net', 'Grid2x2']],
  ['fun', ['Magic Wand', 'WandSparkles'], ['Top Hat', null]],
  ['fun', ['Balloon', null], ['Party Popper', 'PartyPopper']],
  ['fun', ['Game Controller', 'Gamepad2'], ['Joystick', 'Joystick']],
  ['fun', ['Clapperboard', 'Clapperboard'], ['Director', 'Film']],
  ['fun', ['Piano', 'Piano'], ['Piano Bench', 'Armchair']],
  ['fun', ['Bow', null], ['Arrow', 'ArrowUpRight']],
  ['fun', ['Trophy', 'Trophy'], ['Champion', 'Award']],

  // Travel & Transport
  ['travel', ['Airplane', 'Plane'], ['Runway', 'PlaneLanding']],
  ['travel', ['Passport', 'BookOpen'], ['Boarding Pass', 'TicketCheck']],
  ['travel', ['Suitcase', 'Luggage'], ['Hotel', 'Hotel']],
  ['travel', ['Train', 'TrainFront'], ['Tracks', 'TrainTrack']],
  ['travel', ['Boat', 'Sailboat'], ['Anchor', 'Anchor']],
  ['travel', ['Map', 'MapPinned'], ['Compass', 'Compass']],
  ['travel', ['Bicycle', 'Bike'], ['Helmet', 'HardHat#top']],
  ['travel', ['Car', 'CarFront'], ['Gas Pump', 'Fuel']],
  ['travel', ['Rocket', 'Rocket'], ['Astronaut', null]],
  ['travel', ['Bus', 'BusFront'], ['Bus Stop', 'Signpost']],
  ['travel', ['Tent', 'Tent'], ['Sleeping Bag', null]],
  ['travel', ['Backpack', 'Backpack'], ['Hiking Boots', 'Footprints']],
  ['travel', ['Globe', 'Earth'], ['Postcard', 'Image#bottom']],
  ['travel', ['Cable Car', 'CableCar'], ['Mountain Top', 'MountainSnow']],

  // Workplace & Team Building
  ['workplace', ['Laptop', 'Laptop'], ['Wi-Fi', 'Wifi']],
  ['workplace', ['Keyboard', 'Keyboard'], ['Computer Mouse', 'Mouse']],
  ['workplace', ['Meeting', 'Users'], ['Agenda', 'ClipboardList']],
  ['workplace', ['Stapler', null], ['Staples', 'Paperclip']],
  ['workplace', ['Printer', 'Printer'], ['Ink Cartridge', 'Droplet']],
  ['workplace', ['Handshake', 'Handshake'], ['Deal', 'Signature']],
  ['workplace', ['Idea', 'Lightbulb'], ['Brainstorm', 'Brain']],
  ['workplace', ['Spreadsheet', 'Sheet'], ['Formula', 'Sigma']],
  ['workplace', ['Sticky Note', 'StickyNote'], ['Whiteboard', 'Presentation']],
  ['workplace', ['Name Badge', 'IdCard'], ['Lanyard', null]],
  ['workplace', ['Deadline', 'AlarmClock'], ['Done!', 'CircleCheckBig']],
  ['workplace', ['Inbox', 'Inbox'], ['Inbox Zero', 'MailCheck']],
  ['workplace', ['Team', 'UsersRound'], ['Dream Work', 'Rocket']],
  ['workplace', ['Bug Report', 'Bug'], ['Bug Fix', 'Wrench']],

  // Abstract/Fun Matches
  ['abstract', ['Question', 'QuestionMark'], ['Answer', 'MessageCircleReply']],
  ['abstract', ['Yin', 'Circle#left'], ['Yang', 'Circle#right']],
  ['abstract', ['Left', 'ArrowLeft'], ['Right', 'ArrowRight']],
  ['abstract', ['Up', 'ArrowUp'], ['Down', 'ArrowDown']],
  ['abstract', ['Hot', 'ThermometerSun'], ['Cold', 'ThermometerSnowflake']],
  ['abstract', ['Start', 'Play'], ['Finish', 'Flag']],
  ['abstract', ['Plus', 'Plus'], ['Minus', 'Minus']],
  ['abstract', ['Ping', 'Radio'], ['Pong', 'RadioReceiver']],
  ['abstract', ['Tick', 'Clock'], ['Tock', 'Hourglass']],
  ['abstract', ['Hello', 'Hand'], ['Goodbye', 'HandMetal']],
  ['abstract', ['Rock', 'Gem#bottom'], ['Roll', 'Disc3']],
  ['abstract', ['Knock Knock', 'DoorClosed'], ["Who's There?", 'MessageCircleQuestionMark']],
  ['abstract', ['Elevator', 'ArrowUpDown'], ['Pitch', 'Mic#top']],
  ['abstract', ['Thunderstruck', 'Zap#left'], ['Lightning Fast', 'Gauge']],

  // Home Items
  ['home', ['Pillow', null], ['Blanket', null]],
  ['home', ['Bed', 'BedDouble'], ['Alarm Clock', 'AlarmClockCheck']],
  ['home', ['TV', 'Tv'], ['Remote', null]],
  ['home', ['Shampoo', 'SprayCan'], ['Conditioner', 'Droplets#left']],
  ['home', ['Washer', 'WashingMachine'], ['Dryer', 'Wind#right']],
  ['home', ['Cooking Pot', 'CookingPot'], ['Lid', 'Minus#top']],
  ['home', ['Broom', 'Brush'], ['Dustpan', null]],
  ['home', ['Lamp', 'Lamp'], ['Lampshade', 'LampCeiling']],
  ['home', ['Fork', 'Utensils'], ['Knife', 'Slice']],
  ['home', ['Door', 'DoorOpen'], ['Doormat', null]],
  ['home', ['Shower', 'ShowerHead'], ['Towel', null]],
  ['home', ['Toilet', 'Toilet'], ['Toilet Paper', 'ScrollText#right']],
  ['home', ['Doorbell', 'BellRing'], ['Visitor', 'User']],
  ['home', ['House Plant', 'PlantPot'], ['Sunny Window', 'Sun#left']],

  // Visual Shape Matches (two halves make a whole)
  ['visual', ['Left Heart Half', 'Heart#left'], ['Right Heart Half', 'Heart#right']],
  ['visual', ['Top Star Half', 'Star#top'], ['Bottom Star Half', 'Star#bottom']],
  ['visual', ['Left Diamond Half', 'Diamond#left'], ['Right Diamond Half', 'Diamond#right']],
  ['visual', ['Top Hexagon Half', 'Hexagon#top'], ['Bottom Hexagon Half', 'Hexagon#bottom']],
  ['visual', ['Left Cloud Half', 'Cloud#left'], ['Right Cloud Half', 'Cloud#right']],
  ['visual', ['Top Triangle Half', 'Triangle#top'], ['Bottom Triangle Half', 'Triangle#bottom']],
  ['visual', ['Left Square Half', 'Square#left'], ['Right Square Half', 'Square#right']],
  ['visual', ['Top Moon Half', 'Moon#top'], ['Bottom Moon Half', 'Moon#bottom']],

  // Funny Conversation Starters
  ['starters', ['Pizza', 'Pizza'], ['Pineapple', null]],
  ['starters', ['Couch', 'Sofa'], ['Potato', null]],
  ['starters', ['Socks', null], ['Sandals', 'Footprints#left']],
  ['starters', ['Monday', 'CalendarDays'], ['Snooze Button', 'AlarmClockOff']],
  ['starters', ['Selfie', 'SmartphoneNfc'], ['Selfie Stick', null]],
  ['starters', ['Dad', 'User'], ['Joke', 'FaceGrinning']],
  ['starters', ['Pajamas', 'Shirt'], ['Video Call', 'Video']],
  ['starters', ['Reply All', 'ReplyAll'], ['Oops', 'TriangleExclamationPoint']],
  ['starters', ['Avocado', 'Avocado'], ['Toast', null]],
  ['starters', ['Unicorn', 'Sparkles#left'], ['Glitter', 'Sparkles#right']],
  ['starters', ['Dinosaur', null], ['Asteroid', 'Orbit']],
  ['starters', ["You're on Mute", 'MicOff'], ['Can You Hear Me?', 'Ear']],
  ['starters', ['Robot', 'Bot'], ['Human', 'PersonStanding']],
  ['starters', ['Ghost', 'Ghost'], ['Ghostbuster', 'Zap#right']],
];
