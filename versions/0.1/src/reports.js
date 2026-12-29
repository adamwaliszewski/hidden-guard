// What the player reads after a scan: a live status line plus background facts.
const list = (orders) => [...new Set(orders.map((o) => o.protein.name))].join(', ').replace(/, ([^,]*)$/, ' and $1');
const pct = (k) => `${Math.floor(k * 100)}%`;
const n = (v) => Math.floor(v).toLocaleString('en-US');
const DEST = { out: 'the cell membrane, for export', stay: 'the cell membrane, where it will stay', lyso: 'a lysosome' };

function mrna({ order: o }) {
  const name = o.protein.name;
  switch (o.stage) {
    case 'copy': return `The gene for ${name} is being copied. ${n(o.done * o.protein.aa * 3)} of ${n(o.protein.aa * 3)} letters are done.`;
    case 'export': return o.checking ? `Held at a nuclear pore for inspection. It carries the order for ${name}.` : `Carrying the order for ${name} out of the nucleus, towards a pore.`;
    case 'travel': return `Passed inspection. Taking the order for ${name} to a ribosome on the ER.`;
    case 'build': return `A ribosome is reading this strand. The order for ${name} is ${pct(o.done)} complete.`;
    default: return `The order for ${name} is finished, and this strand is being broken down.`;
  }
}

function ribosome({ site }) {
  const o = site.order;
  if (!o) return 'Idle. Waiting for the next order from the nucleus.';
  const name = o.protein.name;
  if (o.stage === 'build') return `Building ${name}: amino acid ${n(1 + o.done * (o.protein.aa - 1))} of ${n(o.protein.aa)}.`;
  if (o.stage === 'bud') return `Finished ${name}. A vesicle is forming around it.`;
  return `Idle. An order for ${name} is on its way here.`;
}

function transport({ order: o }) {
  const name = o.protein.name;
  switch (o.stage) {
    case 'bud': return `Budding off the ER with fresh ${name} inside.`;
    case 'toGolgi': return `Carrying ${name} from the ER to the Golgi apparatus, ${pct(o.done)} of the way.`;
    case 'ship': return `Carrying ${name} to ${DEST[o.protein.dest]}, ${pct(o.done)} of the way.`;
    case 'deliver': return `Fused with its destination and unloading ${name}.`;
    default: return `Its ${name} is inside the Golgi apparatus, being sorted.`;
  }
}

/** Live status by scanned kind: (life, entity) => sentence. */
const STATUS = {
  mrna: (life, e) => mrna(e),
  ribosome: (life, e) => ribosome(e),
  transport: (life, e) => transport(e),
  atp: (life, e) => `This packet is headed for ${e.atp.to}.`,
  mito: (life) => {
    const b = life.at('build').length;
    return `${life.atp.length} packets of ATP are in flight. ${b ? `The biggest customers: ${b} working ribosome${b > 1 ? 's' : ''}.` : 'Demand is low, no ribosome is working.'}`;
  },
  centriole: () => 'Quiet. This cell is not preparing to divide.',
  golgi: (life) => {
    const s = life.at('sort'), c = life.at('toGolgi').length;
    return `${s.length ? `Sorting ${list(s)}.` : 'Nothing to sort right now.'} ${c} incoming, ${n(life.stats.shipped)} shipped so far.`;
  },
  er: (life) => { const b = life.at('build'); return `${b.length} of ${life.sites.length} ribosomes here are working${b.length ? `, on ${list(b)}` : ''}.`; },
  lyso: (life) => `${n(life.stats.enzymes)} enzyme deliveries received so far. ${life.at('ship').some((o) => o.protein.dest === 'lyso') ? 'Another one is on its way.' : 'None on the way.'}`,
  envelope: (life) => `${n(life.stats.copied)} orders copied inside so far. ${life.at('export').length} heading for the exits.`,
  pore: (life) => { const w = life.orders.filter((o) => o.stage === 'export' && o.checking); return w.length ? `Checking an order for ${list(w)}.` : 'Open, no order waiting at any pore.'; },
  chromatin: (life) => { const c = life.at('copy'); return c.length ? `Genes being copied now: ${list(c)}.` : 'No gene is being copied at this moment.'; },
  nucleolus: (life) => `${n(life.stats.subunits)} ribosome subunits assembled so far.`,
  membrane: (life) => `${n(life.stats.exported)} shipments released outside, ${n(life.stats.receptors)} receptors installed so far.`,
  vesicle: () => 'Drifting outside the cell. No traffic with the interior.',
};

export const status = (id, entity, life) => STATUS[id](life, entity);
/** The protein an entity is working on, if any. */
export const cargo = (entity) => (entity?.order || entity?.site?.order)?.protein || null;
/** Changes when an entity starts on something new, so an open report does not silently switch subject. */
export const chapter = (entity) => (entity?.order || entity?.site?.order)?.run ?? entity?.atp?.to ?? 0;
