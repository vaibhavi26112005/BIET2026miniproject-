import elephantPlushImg from '../assets/images/playnest_elephant_plush_1797868349859.jpg';
import magneticSetImg from '../assets/images/playnest_magnetic_set_1797868349585.jpg';
import woodlandPlushiesImg from '../assets/images/playnest_woodland_plushies_1797868349638.jpg';
import sortingBoardImg from '../assets/images/playnest_sorting_board_1797868350071.jpg';
import groceryShopImg from '../assets/images/playnest_grocery_shop_1797868349846.jpg';

// Batch 2 (15 additional unique products): 6 studio photos + 9 bespoke 4:3 product illustrations
import sleepingPandaImg from '../assets/images/playnest_sleeping_panda_1797869091115.jpg';
import unicornPillowImg from '../assets/images/playnest_unicorn_photo_1797870372863.jpg';
import oceanPlushiesImg from '../assets/images/playnest_ocean_photo_1797870373798.jpg';
import woodenVehiclesImg from '../assets/images/playnest_wooden_vehicles_1797869094047.jpg';
import gearworksKitImg from '../assets/images/playnest_gearworks_photo_1797870374654.jpg';
import castleBlocksImg from '../assets/images/playnest_castle_photo_1797870373694.jpg';
import alphabetBoardImg from '../assets/images/playnest_alphabet_board_1797869093961.jpg';
import woodenClockImg from '../assets/images/playnest_clock_photo_1797870375992.jpg';
import scienceKitSvg from '../assets/images/playnest_science_kit.svg';
import bakerySetImg from '../assets/images/playnest_bakery_set_1797869093772.jpg';
import toolboxSetSvg from '../assets/images/playnest_toolbox_set.svg';
import salonKitSvg from '../assets/images/playnest_salon_kit.svg';
import rcCarImg from '../assets/images/playnest_rc_car_1797869095539.jpg';
import emergencyVehiclesImg from '../assets/images/playnest_emergency_photo_1797870372516.jpg';
import ringTossImg from '../assets/images/playnest_ring_toss_1797869093304.jpg';

export const PLAYNEST_TARGET_BUSINESS_ID = 'biz_mxxg4dtx_1b39in';
export const PLAYNEST_TARGET_BUSINESS_NAME = 'PlayNest Toy Store';

export interface PlayNestCatalogSeedItem {
  key: string;
  name: string;
  category: string;
  description: string;
  price: number;
  costPrice: number;
  stockQuantity: number;
  availability: 'In Stock';
  assetUrl: string;
  fileName: string;
  assetFormat: 'photo' | 'illustration';
  pricingTier: 'Value' | 'Mid-Range' | 'Premium';
  funzoneReference?: {
    name: string;
    price: number;
  };
}

export function computeProductProfit(price: number, costPrice: number): {
  profitPerUnit: number;
  profitMarginPct: number;
} {
  const profitPerUnit = Number((price - costPrice).toFixed(2));
  const profitMarginPct = price > 0 ? Number(((profitPerUnit / price) * 100).toFixed(1)) : 0;
  return { profitPerUnit, profitMarginPct };
}

export function normalizeProductTitle(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

// Previously added 5 products (never recreated by batch 2)
export const PLAYNEST_NEW_PRODUCTS: PlayNestCatalogSeedItem[] = [
  {
    key: 'elephant_plush',
    name: 'CuddleCloud Floppy-Ear Baby Elephant Plush (38 cm)',
    category: 'Soft Toys & Plushies',
    description:
      'Meet your child’s gentlest cuddle companion with the CuddleCloud Baby Elephant Plush! Standing 38 cm tall in soothing pastel grey, this huggable soft toy features oversized floppy ears lined with cream polka-dot cotton, a cozy knitted mint-green scarf, and embroidered child-safe eyes.',
    price: 689,
    costPrice: 390,
    stockQuantity: 28,
    availability: 'In Stock',
    assetUrl: elephantPlushImg,
    fileName: 'playnest-cuddlecloud-baby-elephant-plush.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'Golden Retriever Puppy Plush', price: 739 },
  },
  {
    key: 'magnetic_construction',
    name: 'MagnaCreate Color-Frame Magnetic Construction Set (68 Pcs)',
    category: 'Building Toys',
    description:
      'Inspire bold STEM engineering with the MagnaCreate 68-Piece Magnetic Construction Set! Translucent rainbow hollow-frame squares, triangles, pentagons, curved tracks, and a rolling car chassis in a storage tray.',
    price: 999,
    costPrice: 590,
    stockQuantity: 22,
    availability: 'In Stock',
    assetUrl: magneticSetImg,
    fileName: 'playnest-magnacreate-68pc-magnetic-set.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'SnapBuild 3D Magnetic Tiles Set', price: 899 },
  },
  {
    key: 'woodland_plushie_box',
    name: 'Arctic & Woodland Friends Plushie Box Set (4 Pcs)',
    category: 'Soft Toys & Plushies',
    description:
      'A pastel ribboned keepsake gift box containing a snowy baby polar bear, smiling woodland fox, spotted fawn deer, and snowy owl crafted from velvety-soft, non-toxic plush fabrics.',
    price: 2299,
    costPrice: 1420,
    stockQuantity: 14,
    availability: 'In Stock',
    assetUrl: woodlandPlushiesImg,
    fileName: 'playnest-arctic-woodland-plushie-box.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'Jungle Safari Plushie Squad', price: 2499 },
  },
  {
    key: 'shape_color_sorting_board',
    name: 'Montessori Wooden Shape, Color & Number Sorting Board',
    category: 'Learning Toys',
    description:
      'Smooth natural beechwood sorting board with water-based pastel shapes, sturdy stacking pegs, and removable numbered tiles (1 to 5) to build counting and fine motor skills.',
    price: 949,
    costPrice: 520,
    stockQuantity: 32,
    availability: 'In Stock',
    assetUrl: sortingBoardImg,
    fileName: 'playnest-montessori-shape-color-sorting-board.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'Number Peg & Ring Counting Board', price: 899 },
  },
  {
    key: 'wooden_grocery_shop',
    name: 'PlayNest Mini Mart Wooden Grocery Shop & Counter Set',
    category: 'Play Toys',
    description:
      'Sturdy wooden pretend-play grocery stall with fabric awning, produce crates, weighing scale, interactive cash register, and reusable canvas tote.',
    price: 849,
    costPrice: 495,
    stockQuantity: 19,
    availability: 'In Stock',
    assetUrl: groceryShopImg,
    fileName: 'playnest-mini-mart-wooden-grocery-shop.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'FunZone Junior MasterChef Wooden Kitchen Play Set', price: 799 },
  },
];

export const PLAYNEST_ALREADY_ADDED_TITLE_SET = new Set(
  PLAYNEST_NEW_PRODUCTS.map((p) => normalizeProductTitle(p.name)),
);

// 15 NEW unique competitive products exclusively for PlayNest Toy Store (biz_mxxg4dtx_1b39in)
export const PLAYNEST_ADDITIONAL_15_PRODUCTS: PlayNestCatalogSeedItem[] = [
  // --- Soft Toys & Plushies (3) ---
  {
    key: 'sleeping_panda_plush',
    name: 'DreamPaws Sleeping Panda Plush (32 cm)',
    category: 'Soft Toys & Plushies',
    description:
      'Settle in for calm naps and cozy bedtime stories with the DreamPaws Sleeping Panda Plush! Measuring 32 cm in ultra-soft black and cream hypoallergenic plush, this curled-up panda features sleepy embroidered eyelashes, rounded bean-weighted paws, and a pastel sky-blue ribbon bow. Child-safe, lightweight, and machine-washable for everyday hugs and gifting.',
    price: 699,
    costPrice: 395,
    stockQuantity: 26,
    availability: 'In Stock',
    assetUrl: sleepingPandaImg,
    fileName: 'playnest-dreampaws-sleeping-panda-plush.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'Golden Retriever Puppy Plush', price: 739 },
  },
  {
    key: 'rainbow_unicorn_pillow',
    name: 'Rainbow Unicorn Hug Pillow (45 cm)',
    category: 'Soft Toys & Plushies',
    description:
      'Brighten every reading nook and bed with the Rainbow Unicorn Hug Pillow! Crafted as a plump 45 cm bolster plush with a silky pastel rainbow mane, shimmering stitched golden horn, rosy embroidered cheeks, and a soft marshmallow-like fill, it doubles as a bedtime cuddle pillow and charming room accent for kids aged 2 and up.',
    price: 849,
    costPrice: 485,
    stockQuantity: 20,
    availability: 'In Stock',
    assetUrl: unicornPillowImg,
    fileName: 'playnest-rainbow-unicorn-hug-pillow-photo.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'Golden Retriever Puppy Plush', price: 739 },
  },
  {
    key: 'ocean_buddies_plush',
    name: 'Ocean Buddies Sea Animal Plush Collection (3 Pcs)',
    category: 'Soft Toys & Plushies',
    description:
      'Dive into under-the-sea adventures with the Ocean Buddies 3-Piece Plush Collection! This delightful gift trio pairs a smiling sky-blue whale with a ribbed corduroy belly, a cuddly coral octopus with bouncy curled arms, and a gentle mint sea turtle with quilted shell detailing. Made from baby-safe, lint-free plush fabrics perfect for sibling play or gifting.',
    price: 1899,
    costPrice: 1140,
    stockQuantity: 14,
    availability: 'In Stock',
    assetUrl: oceanPlushiesImg,
    fileName: 'playnest-ocean-buddies-plush-trio-photo.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'Jungle Safari Plushie Squad', price: 2499 },
  },

  // --- Building Toys (3) ---
  {
    key: 'wooden_construction_vehicles',
    name: 'Junior Engineer Wooden Construction Vehicle Set (4 Pcs)',
    category: 'Building Toys',
    description:
      'Build miniature city sites right on the playroom floor with the Junior Engineer 4-Piece Wooden Construction Set! Crafted from smooth, FSC-inspired natural beechwood with water-based mustard, slate-blue, and terracotta accents, it includes a tilting dump truck, articulated excavator, sturdy bulldozer, and rolling steamroller with chunky child-safe wheels.',
    price: 949,
    costPrice: 540,
    stockQuantity: 18,
    availability: 'In Stock',
    assetUrl: woodenVehiclesImg,
    fileName: 'playnest-junior-engineer-wooden-vehicles.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'SnapBuild 3D Magnetic Tiles Set', price: 899 },
  },
  {
    key: 'rainbow_gearworks_kit',
    name: 'Rainbow GearWorks Mechanical Building Kit (84 Pcs)',
    category: 'Building Toys',
    description:
      'Spark curiosity about cause-and-effect engineering with the Rainbow GearWorks 84-Piece Building Kit! Kids snap vibrant toothed gears, pillars, axles, and a smooth hand-crank onto the sturdy pegboard base to build spinning chain-reaction machines. Strengthens problem solving, fine motor dexterity, and early mechanical thinking.',
    price: 799,
    costPrice: 460,
    stockQuantity: 24,
    availability: 'In Stock',
    assetUrl: gearworksKitImg,
    fileName: 'playnest-rainbow-gearworks-84pc-kit-photo.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'SnapBuild 3D Magnetic Tiles Set', price: 899 },
  },
  {
    key: 'creative_castle_blocks',
    name: 'Creative Castle Magnetic Building Blocks (52 Pcs)',
    category: 'Building Toys',
    description:
      'Construct sparkling fairy-tale fortresses with the Creative Castle 52-Piece Magnetic Block Set! Featuring translucent gem-toned squares, tall turret cones, arched gate frames, decorative battlements, and mini castle flags, these durable ultrasonic-welded ABS tiles let young architects create towering palaces that glow beautifully in daylight.',
    price: 1299,
    costPrice: 765,
    stockQuantity: 16,
    availability: 'In Stock',
    assetUrl: castleBlocksImg,
    fileName: 'playnest-creative-castle-52pc-magnetic-blocks-photo.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'SnapBuild 3D Magnetic Tiles Set', price: 899 },
  },

  // --- Learning Toys (3) ---
  {
    key: 'alphabet_word_board',
    name: 'Little Genius Alphabet & Word Matching Board',
    category: 'Learning Toys',
    description:
      'Turn early reading into a tactile delight with the Little Genius Wooden Alphabet & Word Matching Board! Crafted on a smooth birch plywood frame with rounded edges, it includes pastel uppercase wooden letter tiles and illustrated picture-word spelling slots (apple, cat, star, tree, bus) that reinforce phonics, letter recognition, and hand-eye coordination.',
    price: 749,
    costPrice: 410,
    stockQuantity: 34,
    availability: 'In Stock',
    assetUrl: alphabetBoardImg,
    fileName: 'playnest-little-genius-alphabet-board.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'Number Peg & Ring Counting Board', price: 899 },
  },
  {
    key: 'montessori_wooden_clock',
    name: 'Montessori Wooden Clock & Time Learning Puzzle',
    category: 'Learning Toys',
    description:
      'Make telling time effortless with the Montessori Wooden Clock & Time Learning Puzzle! Designed from durable natural wood with 12 brightly painted removable number blocks, clearly printed quarter-hour guides (15, 30, 45, 60), and easy-grip color-coded hour and minute hands. Ideal for preschoolers mastering numbers, colors, and daily routines.',
    price: 599,
    costPrice: 330,
    stockQuantity: 38,
    availability: 'In Stock',
    assetUrl: woodenClockImg,
    fileName: 'playnest-montessori-wooden-clock-puzzle-photo.jpg',
    assetFormat: 'photo',
    pricingTier: 'Value',
    funzoneReference: { name: 'Number Peg & Ring Counting Board', price: 899 },
  },
  {
    key: 'junior_scientist_kit',
    name: 'Junior Scientist Educational Experiment Kit',
    category: 'Learning Toys',
    description:
      'Inspire hands-on discovery with the Junior Scientist Educational Experiment Kit! Packed with a sturdy yellow test-tube rack holding 4 leak-resistant tubes, a conical mixing flask, chunky magnifying glass, kid-safe protective goggles, measuring tools, and an easy visual experiment guide covering safe color mixing, fizz reactions, and water science.',
    price: 1399,
    costPrice: 840,
    stockQuantity: 15,
    availability: 'In Stock',
    assetUrl: scienceKitSvg,
    fileName: 'playnest-junior-scientist-experiment-kit.jpg',
    assetFormat: 'illustration',
    pricingTier: 'Premium',
  },

  // --- Play Toys (3) ---
  {
    key: 'deluxe_bakery_set',
    name: 'Little Chef Deluxe Bakery Play Set',
    category: 'Play Toys',
    description:
      'Serve sweet pretend treats all afternoon with the Little Chef Deluxe Bakery Play Set! Styled in soft cream and blush wood, this charming kit includes a 2-tier wooden cupcake stand, frosted cupcakes, croissants, glazed donuts, wooden baguettes, a rolling pin, serving plate, spoon, and a striped cotton baker’s apron for joyful imaginative play.',
    price: 899,
    costPrice: 515,
    stockQuantity: 22,
    availability: 'In Stock',
    assetUrl: bakerySetImg,
    fileName: 'playnest-little-chef-deluxe-bakery-set.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
    funzoneReference: { name: 'FunZone Junior MasterChef Wooden Kitchen Play Set', price: 799 },
  },
  {
    key: 'junior_mechanic_toolbox',
    name: 'Junior Mechanic Wooden Tool Box Play Set',
    category: 'Play Toys',
    description:
      'Encourage budding builders to tinker, twist, and fix with the Junior Mechanic Wooden Tool Box Play Set! The portable natural-wood carry caddy comes loaded with a kid-sized wooden hammer, wrench, screwdriver, hand saw, bolts, and drilled pegs painted in cheerful child-safe colors. Great for coordination, confidence, and cooperative role-play.',
    price: 749,
    costPrice: 425,
    stockQuantity: 25,
    availability: 'In Stock',
    assetUrl: toolboxSetSvg,
    fileName: 'playnest-junior-mechanic-toolbox-set.jpg',
    assetFormat: 'illustration',
    pricingTier: 'Value',
    funzoneReference: { name: 'FunZone Junior MasterChef Wooden Kitchen Play Set', price: 799 },
  },
  {
    key: 'kids_beauty_salon_kit',
    name: 'Kids Beauty Salon Pretend Play Kit',
    category: 'Play Toys',
    description:
      'Bring safe, mess-free styling fun home with the PlayNest Kids Beauty Salon Pretend Play Kit! Presented on a pastel blush vanity tray, this adorable wooden-and-ABS kit includes a play hair dryer, shatterproof hand mirror, wide-tooth comb, pretend perfume atomizer, twist-up toy lipstick, and cute bow hair clips—zero messy makeup, 100% creative play.',
    price: 649,
    costPrice: 365,
    stockQuantity: 30,
    availability: 'In Stock',
    assetUrl: salonKitSvg,
    fileName: 'playnest-kids-beauty-salon-play-kit.jpg',
    assetFormat: 'illustration',
    pricingTier: 'Value',
  },

  // --- Vehicles & Remote Control Toys (2) ---
  {
    key: 'turboracer_rc_car',
    name: 'TurboRacer Remote Control Sports Car (1:16 Scale)',
    category: 'Vehicles & Remote Control Toys',
    description:
      'Race into high-energy play with the TurboRacer 1:16 Scale Remote Control Sports Car! Built with a sleek aerodynamic red-and-navy shell, high-grip rubber tires, glowing LED headlights, and an interference-free 2.4 GHz ergonomic dual-joystick controller for smooth forward, reverse, left, and right drifting across indoor floors and paved courtyards.',
    price: 1499,
    costPrice: 910,
    stockQuantity: 17,
    availability: 'In Stock',
    assetUrl: rcCarImg,
    fileName: 'playnest-turboracer-rc-sports-car.jpg',
    assetFormat: 'photo',
    pricingTier: 'Premium',
  },
  {
    key: 'emergency_vehicle_collection',
    name: 'Mini City Emergency Vehicle Collection (4 Pcs)',
    category: 'Vehicles & Remote Control Toys',
    description:
      'Sound the imaginary sirens and save the day with the Mini City Emergency Vehicle 4-Piece Collection! Includes a red fire truck with extending rescue ladder, white-and-coral ambulance, navy police patrol car, and bright yellow rescue helicopter with spinning rotor. Chunky, rounded, smooth-rolling construction built for toddlers and young city heroes.',
    price: 799,
    costPrice: 455,
    stockQuantity: 29,
    availability: 'In Stock',
    assetUrl: emergencyVehiclesImg,
    fileName: 'playnest-mini-city-emergency-vehicles-photo.jpg',
    assetFormat: 'photo',
    pricingTier: 'Mid-Range',
  },

  // --- Outdoor & Activity Toys (1) ---
  {
    key: 'ring_toss_game_set',
    name: 'Adventure Kids Ring Toss & Target Game Set',
    category: 'Outdoor & Activity Toys',
    description:
      'Get the whole family moving with the Adventure Kids Wooden Ring Toss & Target Game Set! Features an interlocking natural wood cross-base, 5 brightly painted numbered scoring pegs (1 to 5), and 6 durable braided cotton rope rings with color-coded collars. Quick tool-free setup for backyard lawns, birthday parties, balconies, or living-room tournaments.',
    price: 699,
    costPrice: 395,
    stockQuantity: 35,
    availability: 'In Stock',
    assetUrl: ringTossImg,
    fileName: 'playnest-adventure-ring-toss-game-set.jpg',
    assetFormat: 'photo',
    pricingTier: 'Mid-Range',
  },
];

/**
 * Keys of the 6 previously-illustrated products upgraded to authentic DSLR studio photographs
 * in this batch. Remaining 3 illustrations are ready for a follow-up 6-image generation turn.
 */
export const PLAYNEST_PHOTO_UPGRADE_STORAGE_PREFIX = 'playnest_photo_upgrade_v1_';
export const PLAYNEST_PHOTO_UPGRADE_KEYS = new Set<string>([
  'emergency_vehicle_collection',
  'rainbow_unicorn_pillow',
  'ocean_buddies_plush',
  'rainbow_gearworks_kit',
  'creative_castle_blocks',
  'montessori_wooden_clock',
]);
