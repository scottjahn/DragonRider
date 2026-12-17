// Dragon species. All names and designs are original to this game.
export const SPECIES = [
  {
    id: 'striker', name: 'Night Striker', level: 1, breath: 'plasma', breathName: 'Plasma Blast',
    special: 'Shadow Cloak', specialDesc: 'Vanish from hunter sights for 6s', specialCd: 22,
    desc: 'Black as a moonless night and fast as lightning. Fires purple plasma bolts that explode on impact.',
    color: 0x16161d, belly: 0x22222c, accent: 0x9b5cff, wing: 0x1c1c26,
    speed: 1.15, agility: 1.25, hp: 100, scale: 1,
    shape: { body: 1, girth: 0.95, neck: 0.8, head: 1.05, wing: 1.1, tail: 1.1, ears: true, tailFins: true },
  },
  {
    id: 'ember', name: 'Ember Wing', level: 3, breath: 'fire', breathName: 'Flame Stream',
    special: 'Inferno Ring', specialDesc: 'Erupt in a ring of fire that sets everything nearby ablaze', specialCd: 18,
    desc: 'A blazing red dragon that pours out a torrent of flame. Sets wooden hulls burning.',
    color: 0x8c1f0e, belly: 0xd88a3a, accent: 0xffa020, wing: 0xb5371a,
    speed: 1.0, agility: 1.0, hp: 125, scale: 1.1,
    shape: { body: 1.1, girth: 1, neck: 1.1, head: 1, wing: 1.05, tail: 1, horns: 2, spikes: true },
  },
  {
    id: 'venom', name: 'Venom Lash', level: 5, breath: 'acid', breathName: 'Acid Spit',
    special: 'Acid Rain', specialDesc: 'Rain corrosive acid on everything below you', specialCd: 16,
    desc: 'Lean and whip-tailed. Lobs globs of acid that eat through ships over time.',
    color: 0x2f6b1f, belly: 0x9fc25a, accent: 0xb6ff3a, wing: 0x3d8a2a,
    speed: 1.05, agility: 1.15, hp: 120, scale: 1.05,
    shape: { body: 0.95, girth: 0.85, neck: 1.3, head: 0.9, wing: 1, tail: 1.5, horns: 4, spikes: true },
  },
  {
    id: 'thunder', name: 'Thunder Drum', level: 7, breath: 'shockwave', breathName: 'Sonic Shockwave',
    special: 'Sonic Boom', specialDesc: 'A colossal shockwave in every direction', specialCd: 20,
    desc: 'A barrel-chested sea dragon. Its roar is a shockwave that shatters hulls.',
    color: 0x3c4a5c, belly: 0x8c9cae, accent: 0x9ad0ff, wing: 0x4b5c70,
    speed: 0.9, agility: 0.8, hp: 190, scale: 1.4,
    shape: { body: 1.15, girth: 1.35, neck: 0.6, head: 1.3, wing: 0.85, tail: 0.9, horns: 2 },
  },
  {
    id: 'storm', name: 'Storm Crest', level: 10, breath: 'lightning', breathName: 'Chain Lightning',
    special: 'Thunderstorm', specialDesc: 'Call lightning down on every enemy around you', specialCd: 24,
    desc: 'A four-winged sky dragon with a crackling crest. Lightning arcs from foe to foe.',
    color: 0x5a4a2a, belly: 0xc9b07a, accent: 0xfff07a, wing: 0x7a6236,
    speed: 1.3, agility: 1.15, hp: 170, scale: 1.25,
    shape: { body: 1.05, girth: 1, neck: 1.1, head: 1.1, wing: 1.2, tail: 1.2, horns: 6, spikes: true, fourWings: true },
  },
  {
    id: 'mother', name: 'Mother of All Dragons', level: 15, breath: 'frost', breathName: 'Glacier Breath',
    special: 'Alpha Command', specialDesc: 'Every dragon nearby bows to you and joins your side', specialCd: 40,
    desc: 'The ancient queen of dragonkind. A mountain with wings. Her frost breath freezes fleets solid, and all dragons obey her.',
    color: 0xdfe8ee, belly: 0xb9c9d4, accent: 0x6fe0ff, wing: 0xc4d4de,
    speed: 0.95, agility: 0.6, hp: 700, scale: 4,
    shape: { body: 1.2, girth: 1.3, neck: 0.9, head: 1.4, wing: 1.1, tail: 1, horns: 10, tusks: true, spikes: true, crown: true },
  },
];

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
