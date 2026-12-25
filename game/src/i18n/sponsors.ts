// WM-239: the names of the 48 shirt sponsors, the engine's brand index 0…47 in order (docs/setting.md §11). They are
// companies of the colonies, invented for the setting. the app shows the names of the sponsors' list in force
// (sponsors/store.ts, runtime-design §12.10), which may give a slot a real company; these show for a slot the list leaves out.
export const SPONSOR_NAMES: readonly string[] = [
  'Kryovane Cooling', 'Helioduct Energy', 'Aquaferre Waterworks', 'Novastrand Lines', 'Domeforge Habitats', 'Seatlink Colonial',
  'Thalvane Freight', 'Glacivar Ice', 'Orbisal Signal', 'Ferrocyne Metals', 'Lumivault Optics', 'Halcyra Foods',
  'Tessarine Textiles', 'Vortaga Haulage', 'Cryndel Air', 'Merovane Salt', 'Solquist Power', 'Nimbrel Hydro',
  'Stellwind Transit', 'Corvantis Mining', 'Drovane Pumps', 'Ilvaris Medical', 'Kelvanth Coolant', 'Oberane Insurance',
  'Quintaro Credit', 'Rhodane Alloys', 'Sarvex Robotics', 'Umbrisk Shade', 'Valtrine Seeds', 'Wexmoor Filters', 'Xantera Relay',
  'Ystrel Orbital', 'Zelvaris Desalination', 'Aurevane Arrays', 'Brontiq Batteries', 'Calvessa Cargo', 'Deltrane Coolers',
  'Embrisa Greenhouses', 'Fulgora Fusion', 'Gelvantis Ice Haulers', 'Hydrovane Systems', 'Isoqua Purifiers', 'Jorvatek Drives',
  'Lazarine Shipping', 'Maretide Deep Water', 'Nortavo Domes', 'Ozerith Solar', 'Pyrrane Heat Exchange',
]

/** The sponsor's name; an empty string for an index outside the list. */
export const sponsorName = (brand: number): string => SPONSOR_NAMES[brand] ?? ''
