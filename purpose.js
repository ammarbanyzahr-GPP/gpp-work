/* The first lines of the item pop-up (Ammar 25 Dec: "for every selected item, give a brief description for what that item do, then the other details, reduce the other details").
   GPPWhat.of(it, type)    what the item does, one or two short sentences. The first that fits: the item's own text (it.wf), its name (what.enc, encrypted like all project data: equipment, rooms, camp, gates),
                           its kind (below). A new kind of item needs a line here, or wf in its data.
   GPPWhat.brief(it, ...)  the few figures that stay in view: size, levels, quantity. Everything else waits behind the information icon.
   GPPWhat.split(text)     [what must stay in view (hold, sheets that disagree, warnings), plain remarks for behind the icon]
   The texts by name are made by gpp-hosting/item-purpose/what.py and names.py in the project files. */
window.GPPWhat = (() => {
  let T = null;                                                      // what.enc: eq equipment, tx whole sentences, rm rooms, bd buildings, pau pre-assembled units
  const rx = L => L.map(r => [new RegExp(r[0], 'i'), ...r.slice(1)]);
  function load(t) { const d = JSON.parse(t); T = { eq: rx(d.eq), tx: rx(d.tx), rm: rx(d.rm), bd: rx(d.bd), pau: d.pau }; }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1), hit = (L, s) => L && L.find(r => r[0].test(s));

  /* ---------- by name ---------- */
  // equipment: "Pumps ...", what carries it: "Carries the pump, which pumps ..."
  function named(it, type) { if (!T) return ''; const n = String(it.eq || it.nm || ''), info = String(it.info || '').split(' · ')[0];
    if (type === 'Room' || it.xk === 'room') { const r = hit(T.rm, it.nm || info); return r ? r[1] : ''; }
    const s = hit(T.tx, type + ' | ' + (n || it.bn || '') + ' | ' + info); if (s) return s[1];
    const p = /GPP-(\d\d)-PAU/.exec(n || it.id); if (p) { const u = T.pau[p[1]]; return (it.ty === 'FND' ? 'Carries a pre-assembled unit: a' : 'Pre-assembled unit: a') + ' steel module that arrives with the equipment and pipes' + (u ? ' of the ' + u : '') + ' already in it.'; }
    if (it.ty !== 'EQP' && it.ty !== 'FND') return ''; const e = hit(T.eq, n); if (!e) return '';
    return it.ty === 'EQP' && !/steel frame/i.test(n) || !e[1] ? cap(e[2]) + '.' : 'Carries the ' + e[1] + ', which ' + e[2] + '.'; }

  /* ---------- by kind ---------- */
  const has = (s, r) => r.test(String(s || ''));
  // the drain pipes are named after the two pits they join: "OD2 19 MH620 to CB622"
  const ends = id => { const m = /^OD2 \S+ (.+?) to (.+?)( \(\d+\))?$/.exec(id); return m ? ' from ' + m[1] + ' to ' + m[2] : ''; };
  // the parts of an access structure or a tank yard, told by what the item says of itself
  function part(it, t) { const s = t + ' | ' + (it.eq || it.nm || '') + ' | ' + (it.info || '').split(' · ')[0], q = r => has(s, r);
    if (q(/paving inside the dyke/i)) return 'Sealed floor round the tank that holds leaked liquid until it is pumped out.';
    if (it.pav || it.ext || it.gs) return '';
    if (/-STEPS$/.test(it.id)) return 'Steps up to the level of the tank bottom.';
    if (q(/dyke wall/i)) return 'Holds the liquid back if the tank leaks.';
    if (q(/oil containment pit/i)) return 'Catches the oil of the transformer if it leaks.';
    if (q(/grating over the oil pit|grating support/i)) return 'Carries the grating over the oil pit of the transformer.';
    if (q(/crossover/i)) return it.ty === 'FND' ? 'Carries the steel stairs that lead over the wall or the pipes round the tank.' : 'Steel stairs that lead people safely over a wall or over pipes.';
    if (q(/stair pads|stair foundation|pads? .*under the (foot|stairs)/i)) return 'Small pads that carry the feet of the steel stairs.';
    if (q(/footings of the/i) || q(/platform foundation|PLTF|access platform/i) && it.ty === 'FND') return `Carries the steel platforms and stairs that give access to the ${q(/compressor/i) ? 'compressor' : q(/bullets/i) ? 'bullets' : q(/tank/i) ? 'tank' : 'equipment'}.`;
    if (q(/access platform|platform \d+ on top/i)) return 'Steel platform from which people reach the valves and instruments.';
    if (q(/caged ladder|^stair|stair \d+/i)) return 'Way up for people, for operation and maintenance.';
    if (q(/handrails? on/i)) return 'Keeps people from falling off the edge.';
    if (q(/access steel/i)) return 'Ladder and platforms for getting down into the pit of the drum.';
    if (q(/pipe and cable supports|pipe supports? for|pipe sleepers/i)) return 'Holds pipes above the ground.';
    return ''; }
  function steel(it) { const s = [it.eq, it.nm, it.bn].filter(Boolean).join(' ') + ' | ' + (it.info || '') + ' | ' + it.id, q = r => has(s, r);
    if (q(/OHTL.*tower|lattice tower/i)) return 'Holds the overhead power line above the ground.';
    if (q(/gantry/i)) return 'Holds the end of the overhead power line, where it comes down to the substation.';
    if (q(/bus-?duct/i)) return 'Holds up the bus duct, which carries the electricity from the generator to the step-up transformer.';
    if (q(/transformer shed/i)) return 'Steel roof over the step-up transformer, against sun and rain.';
    if (q(/transformer rooms/i)) return 'Carries the roof over the transformer rooms.';
    if (q(/piperack|-PAR-|\bPR-?\d/i)) return 'Long steel frame that carries pipes and cables above the ground between the units.';
    if (q(/pipe supports?/i)) return 'Holds pipes above the ground and keeps them in place.';
    if (q(/compressor . platform/i)) return 'Platform round the compressor for operation and maintenance.';
    if (q(/PF-\d/)) return 'Steel platform from which people reach valves and instruments above the ground.';
    if (q(/local equipment room/i)) return 'Carries the raised equipment room, with stairs and platforms to reach its doors.';
    if (q(/equipment stand/i)) return 'Holds equipment above the floor.';
    if (q(/overhead protection/i)) return 'Shields the rooms below the roof from explosions and falling fragments.';
    if (q(/garage/i)) return 'Frame that carries the roof and walls of the garage.';
    if (q(/steel frame/i)) return 'Frame of the building: carries its roof and wall cladding.';
    return 'Steel frame that carries equipment, pipes or platforms.'; }

  function footing(it) { const n = (it.nm || '') + ' | ' + (it.info || ''), e = String(it.eq || '');
    if (it.sf) return has(n, /expansion band/i) ? 'Closes the gap that was left open in the strip footings, so that the building can shrink before it is joined.' : has(n, /brick wall/i) ? 'Carry the brick walls and spread their weight along the ground.' : 'Carry the concrete walls and spread their weight along the ground.';
    if (it.pb) return 'Tie the footings together at ground level and carry the ground floor walls.';
    if (it.pav) return 'Hard, washable ground round the equipment. It slopes, so that rain and spills run to the catch basins.';
    if (it.ext) return ({ apron: 'Keeps rainwater away from the walls and foundations of the building.', ramp: 'Leads from the ground to the door without a step, for wheels and wheelchairs.', step: has(n, /deck/i) ? 'Outdoor floor with seats beside the building.' : 'Lead from the ground up to the door.', drain: has(n, /sump/i) ? 'Collect spilled liquid, so that it can be pumped out.' : 'Collects water from the floor and leads it to the drain.' })[it.ext] || '';
    if (it.gs) return 'Ground floor of the building: carries people, goods and equipment.';
    if (has(e, /pipe support/i)) return 'Carries a steel support that holds pipes above the ground.';
    if (has(e, /piperack|-PAR-|\bPR-?\d/i)) return 'Carries the piperack, the steel frame that takes pipes and cables from unit to unit.';
    if (has(e, /steel platform/i)) return 'Carries a steel platform from which people reach valves and instruments.';
    if (has(e, /platform/i)) return 'Carries the platform round the compressor, for operation and maintenance.';
    if (has(n, /brick wall/i)) return 'Carry the brick walls and spread their weight on the ground.';
    if (!it.eq && (it.m || /^\d+ /.test(it.info || '') || /footings/i.test(n))) return 'Carry the columns of the building and spread their load on the ground.';
    if (!it.eq && it.bn && (it.bk || it.st)) return 'Raised block that carries equipment inside the building.';
    return 'Carries the equipment and spreads its load on the ground.'; }

  /* the rooms on the two sides of a door or window: a look 0.4 and 0.9 m past the wall on each side of the opening. '' = outside or not known */
  let RL = () => [], RB = null;
  const inside = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [u, v] = p[j]; if ((b > y) !== (v > y) && x < (u - a) * (y - b) / (v - b) + a) c = !c; } return c; };
  const short = n => String(n || '').replace(/\s*\([^)]*\)/g, '').split(' / ')[0].replace(/ ?& ?/g, ' & ').trim();
  function roomAt(bn, x, y) { if (!RB) { RB = new Map(); for (const r of RL()) if (r.ty === 'ARM' && r.nm && r.g) { const k = r.bn || ''; RB.has(k) || RB.set(k, []); RB.get(k).push(r); } } const r = (RB.get(bn || '') || []).find(r => r.g.some(g => g.p && inside(x, y, g.p))); return r && !/\(outside\)/.test(r.nm) ? short(r.nm) : ''; }
  function sides(it) { let b = (it.op || [])[0]; if (!b) { const p = it.g && it.g[0] && it.g[0].p; if (!p || !p[0] || !p[0].length) return null; const X = p.map(q => q[0]), Y = p.map(q => q[1]); b = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; }
    const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, w = b[2] - b[0], h = b[3] - b[1], flat = w > h, t = Math.min(w, h) / 2; // flat: the wall runs east-west, so the rooms lie north and south
    return [1, -1].map(s => { for (const d of [0.4, 0.9]) { const n = flat ? roomAt(it.bn, x, y + s * (t + d)) : roomAt(it.bn, x + s * (t + d), y); if (n) return n; } return ''; }); }
  const the = n => (/\d$/.test(n) ? '' : 'the ') + n;
  function door(it) { const [a, b] = (sides(it) || ['', '']).map(n => n && the(n)), ex = has(it.info, /external/i), d = it.dk === 'sh' ? 'Large rolling door for equipment and goods' : 'Door';
    if (a && b) return d + (a === b ? ' inside ' + a : ' between ' + a + ' and ' + b) + '.'; if (a || b) return d + (ex ? ' from outside into ' : ' of ') + (a || b) + '.';
    return d + (it.dk === 'sh' ? '.' : ex ? ' into the building from outside.' : ' between two rooms.'); }

  const BY = {
    MH: it => /SMH|-MH-27-/.test(it.id + ((it.mh || {}).no || '')) ? 'Joins the sewer pipes of the buildings, and gives access to inspect and clean them.' : 'Joins the drain pipes that carry rain and wash water, and gives access to inspect and clean them.',
    CB: it => 'Collects rain and wash water from the paving and passes it to the drain pipes.' + ((it.cb || {}).tr ? ' Sand settles in it first.' : ''),
    DCH: () => 'Collects water along the edge of the paving and leads it to the drains.',
    VAP: it => { const n = (it.mh || {}).no || it.note || it.id; return has(n, /VAP-28|drain/i) || /VAP-28/.test(it.id) ? 'Gives access to the valve of a buried drain pipe.' : has(n, /VAP-01/) || /^VAP-\d{4}/.test(it.id) ? 'Gives access to a valve of the buried fire water main, so that a part of it can be shut off.' : 'Gives access to a valve of a buried pipe.'; },
    EDB: it => it.tel ? 'Concrete block with ducts that takes telecom cables under roads and paving, safe from the traffic.' : 'Concrete block with ducts that takes electrical cables under roads and paving, safe from the traffic.',
    IDB: () => 'Concrete block with ducts that takes instrument cables under roads and paving, safe from the traffic.',
    CT: it => it.bn ? 'Channel in the floor for the electrical cables of the building, closed with cover plates.' : 'Channel in the ground for electrical cables. Its covers can be lifted to reach them.',
    ICT: () => 'Channel in the ground for instrument cables. Its covers can be lifted to reach them.',
    PPS: () => 'Slab over a buried pipe that spreads the load of traffic, so that the pipe is not crushed.',
    FEX: () => 'Digging and filling for the foundations.',
    PIPE: it => { const d = it.pp || {}, u = d.use ? ' of the ' + d.use.replace(/ \([^)]*\)/g, '').replace(', through', ' through') : ''; if (it.slv) return 'Steel casing under the road, through which the ' + String(d.sv || 'pipe').replace(/ \d+"$/, '').replace(/^./, c => c.toLowerCase()).replace(/od2/i, 'OD2') + ' can pass.';
      if (it.cdt) return 'Plastic ducts under the paving for the cables of the transformer.';
      if (it.ws) return ({ CW: 'Brings clean cold water to the taps, showers and toilets of the building.', HW: 'Brings hot water to the taps and showers of the building.', SW: 'Brings service water into the building, for cleaning and similar uses.', WS: 'Brings water from the site network to the buildings.', SD: 'Takes the waste water' + (u || ' of the toilets') + ' to the sewer.', WW: 'Takes the waste water' + u + ' out of the building.', OD: 'Takes the water' + u + ' to the open drain.' })[it.ws] || 'Takes the water' + u + ' out of the building.';
      return 'Carries rain and wash water by gravity' + (ends(it.id) || ' from the paving to the drains') + '.'; },
    FND: footing,
    COL: it => it.frm ? 'Concrete frame round the transformer. It carries the walls, the roof and the sheeting.' : it.inf && !it.kn ? steel(it) : 'Carry the beams and the roof down to the foundations.',
    BM: it => it.rw ? (has(it.nm, /under the plinth/i) ? 'Hold back the soil round the lowered floor and carry the plinth beams.' : 'Carry the roof and make the building stiff and strong.') : 'Carry the roof slab and pass its weight to the columns.',
    SLB: it => it.dck ? (/-RF-/.test(it.id) ? 'Concrete roof over the rooms inside the building, cast on a steel deck.' : 'Upper floor of the building, cast on a steel deck.') : 'Flat roof of the building. It carries the roofing and the equipment on the roof.',
    PAR: it => has(it.nm, /canopy/i) ? 'Raised edge that keeps rainwater on the canopy until it reaches the drain.' : 'Low wall round the edge of the roof that holds the waterproofing and protects people on the roof.',
    RPD: it => 'Raises ' + (has(it.info, /FAN/) ? 'a fan' : has(it.info, /duct/i) ? 'the air duct' : has(it.info, /stack/i) ? 'the ventilation stack' : 'equipment') + ' above the waterproofing of the roof.',
    ARM: it => 'Room of the building.',
    AWL: it => { const i = it.info || '', m = /encloses ([^·]+)/.exec(i), r = m ? m[1].trim() : ''; if (it.fn) return 'Keeps people away from what stands behind it.';
      if (has(it.id, /^TRF-/)) return 'Fire wall of the transformer: keeps a fire from spreading to what stands beside it.'; if (has(i, /cubicle|showers|shower area/i)) return 'Divides the toilets or showers into cabins.'; if (has(i, /freezer/i)) return 'Insulated wall that keeps the cold in the freezer rooms.';
      return has(i, /^External/i) ? 'Outer wall: keeps heat, dust and noise out' + (r && r.length < 60 ? ' of ' + r : ' of the building') + '.' : r && r.length < 90 && r.includes(',') ? 'Separates ' + r.replace(/, ([^,]*)$/, ' and $1') + '.' : r && r.length < 90 ? 'Separates ' + r + ' from the space beside it.' : 'Separates the rooms on its two sides.'; },
    ADR: it => { const m = /^Door SD\d+, (.+)$/.exec(it.nm || ''); return m ? 'Door: ' + m[1] + '.' : ({ mg: 'Gate through the fence, for access to the equipment behind it.', cu: 'Door of a toilet or shower cabin.', fr: 'Lined opening in the wall without a door leaf.' })[it.dk] || door(it); },
    AWN: it => it.fw || it.nm ? 'Divides the room and lets light through.' : (s => 'Lets daylight into ' + (s && (s[0] || s[1]) ? the(s[0] || s[1]) : 'the room') + '.')(sides(it)),
    ARF: it => has(it.info, /shed|garage|transformer|metal roof/i) ? 'Keeps rain and sun out.' : 'Keeps rain and heat out of the building.',
    AEX: it => has(it.id, /^TRF-/) ? 'Closes the sides of the transformer shed above the concrete frame.' : 'Protects the outside walls from the weather and gives the building its look.',
    AXT: it => { const i = it.info || '', n = it.nm || '';
      return ({ joint: 'Lets the parts of the building move apart with heat and settlement, and keeps rain, dust and fire out of the gap.', canopy: has(n, /\bdoor/i) ? 'Keeps rain and sun off the door.' : 'Shades the wall, the windows or the deck below it.', ladder: 'Way up to the roof or a high platform, for maintenance.', handrail: 'Gives people a hold and keeps wheels on the ramp.', railing: 'Keeps people from falling off the edge.', hatch: 'Lid in the roof through which people climb out for maintenance.', upstand: has(n, /pedestal/i) ? 'Raises the air duct above the waterproofing of the roof.' : 'Takes pipes or ducts through the roof without letting rain in.', inwall: 'Insulated wall between the hall and the space above the rooms.', inroof: 'Insulated ceiling over the rooms inside the hall.', hood: 'Covers the rolled-up shutter above the door.', kerb: has(n, /cofferdam/i) ? 'Low wall that keeps spilled water or diesel inside the shelter.' : 'Low concrete edge on which the fence stands.', partition: has(n, /^Enclosing|^Shaft/i) ? 'Closes the upper floor off from the space round it.' : 'Separates the rooms on its two sides.', door: has(n, /shutter/i) ? 'Large door that rolls up, for bringing in equipment.' : 'Door of the room.', window: 'Lets daylight into the room.', stair: 'Leads people to the upper floor.', rwp: 'Lead the rainwater from the roof down to the ground.' })[it.xk] || ''; },
    LSC: it => ({ interlock: has(it.nm, /strip to the road/i) ? 'Paved way from the road to the equipment, for people and service vehicles.' : 'Paved ground for walking and light vehicles. Tiles can be lifted and laid again.', gravel: 'Lets leaked oil run into the pit and smothers a fire on its way.', grass: 'Green area that keeps the dust down round the buildings.', tree: 'Trees that give shade and break wind and dust.', shrub: 'Flowering shrubs that brighten the place.', walkway: 'Shades people on their way between the buildings.', barrier: 'Stops vehicles from driving onto the walkway or into the building.' })[it.xk] || '',
    EQP: () => ''
  };
  // other kinds, by the name of their type: lines for what other threads may add (lighting, detectors, cables), so that no new kind stays without a text
  const KIND = [[/flood ?light|light pole|street ?light/i, 'Lights the area at night.'], [/emergency light|exit (light|sign)/i, 'Shows the way out when the power fails.'], [/light/i, 'Gives light to work and walk safely.'], [/gas detector/i, 'Raises the alarm when gas leaks.'], [/(flame|fire) detector/i, 'Raises the alarm when it sees a flame.'], [/smoke detector/i, 'Raises the alarm when there is smoke.'], [/heat detector/i, 'Raises the alarm when it gets too hot.'], [/call point/i, 'Button that people press to raise the fire alarm.'], [/beacon|sounder|horn|siren/i, 'Warns people by light or sound when there is an alarm.'], [/speaker/i, 'Gives announcements and alarms.'], [/camera|cctv/i, 'Lets the control room and security see the area.'], [/hydrant/i, 'Supplies fire hoses with water.'], [/monitor/i, 'Throws a jet of water or foam at a fire from a distance.'], [/cable (tray|ladder)|ladder rack/i, 'Carries cables above the ground from place to place.'], [/junction box/i, 'Joins the cables of several instruments into one.'], [/transmitter|gauge|instrument/i, 'Measures the process and sends the value to the control room.'], [/overhead line|conductor|power line/i, 'Carries electricity between the plant and the network.'], [/earth(ing)?/i, 'Leads lightning and fault current safely into the ground.'], [/socket/i, 'Gives power for portable tools.'], [/duct/i, 'Leads air through the building.'], [/water ?proof|roof/i, 'Keeps rain out of the building.'], [/wall/i, 'Encloses the rooms of the building.'], [/room/i, 'Room of the building.'], [/ramp/i, 'Leads from the ground to the door without a step.']];

  // things in the rooms (furniture of fur.js, lights and sockets of dis.js), by their name; the first line that fits
  const THING = [
    // lights, sockets, boards
    [/fire alarm.*panel/i, 'Receives the signals of the fire detectors and raises the alarm.'], [/exit sign.*(right|left)/i, 'Shows people the way out in an emergency, close to the floor so that it is seen in smoke.'], [/exit sign/i, 'Marks the way out. It stays lit when the power fails.'], [/high bay/i, 'Lights a high hall from above.'], [/flood ?light/i, 'Lights the ground outside the building at night.'], [/bulkhead|wall light/i, 'Lights the outside of the building and its doors.'], [/down ?light/i, 'Small round ceiling light for toilets and passages.'], [/linear led|batten/i, 'Long light for technical rooms and stores.'], [/panel light/i, 'Flat ceiling light for offices and rooms.'], [/light switch, two/i, 'Switches two groups of lights on and off.'], [/light switch/i, 'Switches the lights on and off.'], [/^.*\blight\b/i, 'Gives light to work and walk safely.'],
    [/cable (tray|ladder).*support|tray support/i, 'Carries the cable tray.'], [/cable (tray|ladder)/i, 'Carries cables from place to place, out of the way and easy to reach.'], [/crane/i, 'Switches the power of the overhead crane on and off.'], [/incomer/i, 'Takes in the power supply of the building and passes it to the switchgear.'], [/bus (bridge|duct|bar)/i, 'Links the electrical panels with solid conductors in place of cables.'], [/switchgear|switchboard/i, 'Shares the main power out to the boards and machines and switches it off when there is a fault.'], [/motor control/i, 'Starts, stops and protects the electric motors.'], [/control panel/i, 'Watches and controls the equipment that is connected to it.'], [/\bups\b.*(panel|cabinet|board)|^ups\b/i, 'Keeps computers and controls running when the power fails.'], [/batter(y|ies)/i, 'Store power for the time when the supply fails.'], [/transformer/i, 'Changes the voltage of the power supply.'],
    [/emergency light.*board/i, 'Shares the power out to the emergency lights and protects each circuit.'], [/light.*distribution board/i, 'Shares the power out to the lights and protects each circuit.'], [/small power.*board/i, 'Shares the power out to the sockets and small machines and protects each circuit.'], [/distribution board/i, 'Shares the power out to the lights and sockets of the area and protects each circuit.'], [/socket.*ups/i, 'Sockets for computers. They stay live when the power fails.'], [/socket 63|three phase/i, 'Power point for large machines.'], [/socket 25/i, 'Power point for an appliance that needs more current.'], [/socket/i, 'Power point for tools and appliances.'], [/water heater/i, 'Heats water for the taps and showers.'],
    // kitchen and canteen
    [/cold room|walk-in/i, 'Cold room that keeps a large stock of food fresh or frozen.'], [/hot air.*steriliz/i, 'Dries and disinfects the clean dishes with hot air.'], [/steriliz/i, 'Disinfects knives between uses.'], [/warming|food serving/i, 'Keeps cooked food warm while it is served.'], [/salad bar|dessert bar/i, 'Counter where people help themselves to food.'], [/platform refrigerator/i, 'Worktop with a refrigerator below it.'], [/fridge|refrigerator|display cabinet/i, 'Keeps food and drinks cold.'], [/proofer/i, 'Keeps dough warm and moist so that it rises.'], [/pizza oven/i, 'Bakes pizza on a moving belt.'], [/steam oven/i, 'Cooks large amounts of food with steam and hot air.'], [/three-door oven|deck oven/i, 'Bakes bread and cakes.'], [/dough press/i, 'Presses dough flat.'], [/dough mixer/i, 'Kneads dough.'], [/^mixer/i, 'Mixes batter and cream.'], [/flour|sugar bin/i, 'Holds baking ingredients and rolls to where they are needed.'], [/cake cart/i, 'Rolls trays of bakery goods between the oven and the shelves.'],
    [/meat grinder/i, 'Minces meat.'], [/vegetable cutter/i, 'Cuts vegetables.'], [/coffee grinder/i, 'Grinds coffee beans.'], [/coffee machine/i, 'Makes coffee.'], [/water boiler/i, 'Supplies boiling water for drinks.'], [/tea cabinet/i, 'Counter and shelves for making tea.'], [/fryer/i, 'Fries food in hot oil.'], [/pasta/i, 'Boils pasta and noodles.'], [/soup pot/i, 'Cooks soup in large amounts.'], [/wok|stir-fry/i, 'Cooks food quickly over high heat.'], [/teppanyaki|griddle|grill with/i, 'Grills food on a hot plate.'], [/stove combination/i, 'Worktop between the stoves.'], [/stove|cooking/i, 'Cooks food in pots and pans.'], [/surface burner/i, 'Browns the top of dishes with heat from above.'], [/horn hood/i, 'Draws off the steam of the dishwasher.'], [/dishwasher/i, 'Washes the dishes on a moving belt.'], [/dirty dish/i, 'Place where used dishes are cleared and rinsed.'], [/clean dish/i, 'Place where the washed dishes come out.'], [/meal receiving/i, 'Table where used plates are handed in and scraped.'], [/fish cleaning/i, 'Table with a sink for cleaning fish.'], [/high-pressure shower/i, 'Spray tap for rinsing in the kitchen.'], [/floor washing/i, 'Hose for washing the floor.'], [/fly killer/i, 'Keeps flies away from the food.'], [/basin sink|double-star sink|double-star workbench/i, 'Sinks for washing food and pots.'], [/hand washing/i, 'Sink where the kitchen staff wash their hands.'], [/wall-mounted|flat shelf/i, 'Keeps kitchen goods within reach.'], [/four-door cupboard/i, 'Stores dishes.'], [/^workbench$/i, 'Table for repair work.'], [/workbench$/i, 'Table to work on.'],
    // sanitary
    [/safety shower|eye ?wash/i, 'Rinses chemicals off the eyes and the body at once after an accident.'], [/squat toilet/i, 'Flush toilet at floor level.'], [/^(wc|toilet)$/i, 'Flush toilet with a seat.'], [/grab bars/i, 'Toilet for wheelchair users, with bars to hold on to.'], [/urinal screen|cubicle panel/i, 'Thin partition that gives privacy.'], [/cubicle door/i, 'Door of a toilet cabin.'], [/urinal/i, 'Toilet for men, used standing.'], [/toilet paper/i, 'Holds the toilet paper.'], [/countertop|basin counter/i, 'Counter that carries the wash basins.'], [/wash basin|wash trough/i, 'Place to wash hands.'], [/hand dryer/i, 'Dries hands with warm air.'], [/tissue/i, 'Gives out paper towels.'], [/mop sink/i, 'Sink for filling and emptying cleaning buckets.'], [/^shower/i, 'Place to shower.'], [/^sink/i, 'Sink with a tap, for washing up.'], [/janitor/i, 'Stores the cleaning tools and products.'], [/potable water tank/i, 'Stores drinking water for the building.'], [/water supply pump/i, 'Pumps drinking water from the tank to the taps.'], [/strip foundation/i, 'Carries the water tank.'],
    // clinic
    [/partition curtain/i, 'Curtain that gives a patient privacy.'], [/examination bed/i, 'Bed on which the doctor examines a patient.'], [/hospital bed/i, 'Bed for a patient who has to stay.'], [/medical cart/i, 'Rolls medical tools and medicines to the patient.'], [/medicine/i, 'Stores medicines.'], [/bedside/i, 'Small table beside the bed of a patient.'],
    // laboratory, workshop, stores
    [/fume hood/i, 'Closed work space that draws harmful fumes away from the user.'], [/exhaust hood/i, 'Movable arm that draws fumes away where they arise.'], [/side bench|central bench/i, 'Laboratory table for tests, with room for the instruments.'], [/chemical storage cabinet/i, 'Stores chemicals safely.'], [/sample cabinet/i, 'Keeps samples and draws their vapours away.'], [/guard rail/i, 'Protects the rack from forklift trucks.'], [/pallet rack|heavy duty rack|storage shelves/i, 'Stores goods on pallets on several levels.'], [/shel(f|ving)/i, 'Stores goods and tools.'], [/air compressor/i, 'Supplies compressed air for tools.'], [/valve work bench/i, 'Table for repairing valves.'], [/work ?bench|^bench$/i, 'Table for repair work.'], [/ppe/i, 'Stores helmets, gloves and other protective equipment.'], [/helmets/i, 'Hooks for helmets and coats.'], [/shoe rack/i, 'Keeps shoes.'], [/changing room bench/i, 'Bench to sit on while changing clothes.'], [/locker|changing room cabinet/i, 'Keeps clothes and personal things locked.'],
    // control rooms and offices
    [/electrical cabinet/i, 'Holds switches and controls.'], [/telecom cabinet/i, 'Holds the telephone and network equipment.'], [/operator console|console unit/i, 'Desk from which the operators watch and control the plant.'], [/training console/i, 'Desk where operators learn to run the plant on a simulator.'], [/security desk/i, 'Desk from which the guards watch the site.'], [/wall display|wall screen/i, 'Large screen that the whole room can see.'], [/printer table/i, 'Table for the printer.'], [/printer|copier/i, 'Prints and copies documents.'], [/screens? and keyboard/i, 'Computer for office work.'], [/office table/i, 'Place to work.'], [/cabinet/i, 'Keeps files and documents.'], [/reception counter/i, 'Desk where visitors are received.'], [/pantry/i, 'Counter for drinks and small meals.'],
    [/chair with table top/i, 'Chair with a small writing table, for training.'], [/bench/i, 'Seats for people who wait.'], [/sofa/i, 'Soft seat for visitors and breaks.'], [/(meeting|conference) chair/i, 'Seat at the meeting table.'], [/(dining|break room|leisure) chair|round table$/i, 'Seat at the table.'], [/(office|workstation|swivel|operator|doctor|workshop) chair/i, 'Seat to work from.'], [/reception chair/i, 'Seat at the reception.'], [/visitor/i, 'Seat for a visitor.'], [/chair|stool/i, 'Seat for one person.'], [/dining table|break room table/i, 'Table to eat at.'], [/leisure table|tea table|^round table/i, 'Small table for a talk or a break.'], [/meeting table|conference table/i, 'Table for meetings.'], [/training desk/i, 'Desk for people in training.'], [/desk/i, 'Place to work.'], [/table/i, 'Table to work on.']
  ];
  const thing = name => ((THING.find(k => k[0].test(name || '')) || KIND.find(k => k[0].test(name || ''))) || [, ''])[1];

  function of(it, type) { if (it.wf) return it.wf; const t = type || '';
    return (/^(FND|COL)$/.test(it.ty) && part(it, t)) || (it.ty === 'COL' && it.inf && !it.kn && !(T && /PAU/.test(it.eq || it.id)) ? steel(it) : '') || named(it, t) || (BY[it.ty] ? BY[it.ty](it) : '') || (KIND.find(k => k[0].test(t)) || [, ''])[1]; }

  /* ---------- the few figures ---------- */
  const EL = v => 'EL.' + (Math.round(v * 1000) / 1000).toFixed(3);
  // the levels to know: a pipe its two inverts, a pit its top and invert, everything else top and underside; blinding, fill and covers are left to the details
  function levels(it, L) { if (!L) return ''; const R = L.rows.filter(r => typeof r[1] === 'number' && !/blinding|structural fill|cover slab|diameter/i.test(r[0])); if (!R.length) return '';
    const mark = L.as ? ' (partly assumed)' : '', inv = R.filter(r => /invert/i.test(r[0]));
    if (it.ty === 'PIPE' && inv.length) return 'invert ' + EL(inv[0][1]) + (inv.length > 1 && inv[1][1] !== inv[0][1] ? ' to ' + EL(inv[1][1]) : '') + mark;
    const s = [...R].sort((a, b) => b[1] - a[1]), a = s[0], b = inv[0] || s[s.length - 1];
    return s.length < 2 ? (/underside|bottom/i.test(a[0]) ? 'bottom ' : 'top ') + EL(a[1]) + mark : 'top ' + EL(a[1]) + ' · ' + (inv[0] ? 'invert ' : 'bottom ') + EL(b[1]) + mark; }
  const SKIP = /shown for information only|^for information only|^sequence|drawing bill|IQ-GMP|rev \d|^(ON HOLD|falling|compacted soil)|finishing schedule|standard drawing|on the drawing\b|^steel$|from the drawing$|^Steel pipe support CIV/i;
  function brief(it, L, qty, type) { const lv = levels(it, L), P = String(it.info || '').split(' · ').map(s => s.replace(/^IQ-GMP.*/, '').replace(/, shown for information only/i, '').replace(/ \((door|window) schedule[^)]*\)/i, '').replace(/^External wall finish: /, '').replace(/^1 (footing|beam|column)s\b/, '1 $1').trim()), out = []; let n = 0;
    // the size and what goes with it: at most two short parts that say something the heading, the description and the levels do not say yet
    P.forEach((s, i) => { if (!s || SKIP.test(s) || (lv && /EL\.? ?[+\d]/.test(s) && !/\d ×|\d m\b/.test(s)) || (i === 0 && !/\d/.test(s)) || s === it.nm || s === type || type && s.toLowerCase().startsWith(type.toLowerCase()) || /^(encloses|grids?) /i.test(s)) return; if (/^sequence/i.test(P[i - 1] || '')) return;
      if (s.length > 60) s = s.split(/, |; | \(/)[0]; if (s.length > 60 || n + s.length > 75 || out.length > 1) return; out.push(s); n += s.length; });
    return [...out, lv, qty].filter(Boolean).join(' · ').replace(/^[a-z](?!n\d)/, c => c.toUpperCase()); }

  /* ---------- remarks ---------- */
  // plain remarks: where a tag, a size or a place was read. Whatever is not on this list stays in view, so that a warning written later is never lost behind the icon
  const PLAIN = [/^\d\d-[A-Z-]+\d\d-[\d-]+, (from|valve pit (on|between|of the)|closed drain|added)/, /^\d\d-(CB|MH|VAP|GTG|MRU)[\w-]+[.,]? ?(TYPE|pipe protection|\(\d{6}|\(1\d{5}|$)/, /^Line [\d-]+(\.|, 230)/, /^Trench [\d ]/, /^Our tag/, /^No tag on/, /^No name /, /^Tag from/, /^Untagged/, /^Sanitary manhole/, /^Flows to/, /^Receives from/, /^Invert calculated/, /^150103 rev/, /^Pipe protection slab\.$/, /^(Section \d+ on|Slab on the|\d+ mm separating|Build-up|200 thick: two|Detail)/, /^Added /, /^(Position|Place|Places|Each pad|Turned like|Levels assume|Covers:|Includes the|Size \d|Size and depth are|Intermediate wall|Joints,|Closure strip|Length taken|Top of concrete from|Route corrected|Shown as|Was shown|Part of the|Moved|Simplified|Sheet \d+ shows no|Joined to|Each leg|Cable trench inside|Sized from|Placed|Ends taken|Thickness assumed|Base slab|Closed duct|Open gap|PLTF-\d+ on|Wall elevations|Over each column|300 mm into|\d+ mm thickness|\d+ mm into)/, /^141601 (prints the depth|shows no inter)/, /^The (label prints 1000W|foundations inside|top level is not|steel schedule on)/, /^One end lies/, /^Placed at/];
  const RED = /\bhold\b|HOLD|not (?:agree|match)|disagree|to be confirmed|do not cast|before the slab is cast|overlaps|not a real/i;
  const cut = t => String(t || '').split(/(?<=[.;])\s+(?=(?!To be confirmed|The vendor drawing keeps their)[A-Z0-9⚠"])|\s+(?=On hold:)|\s*·\s+(?=ON HOLD|Continues on)/).map(s => s.trim()).filter(Boolean);
  function split(t) { const a = [], b = []; for (const s of cut(t)) (RED.test(s) || !PLAIN.some(p => p.test(s)) ? a : b).push(s); return [a.join(' '), tidy(b.join(' '))]; }
  // the holds and open questions written into a long text (info, remarks of the levels)
  const parts = t => String(t || '').split(' · ').flatMap(cut);
  const alerts = t => parts(t).filter(s => RED.test(s)).map(s => s[0].toUpperCase() + s.slice(1).replace(/^n hold on that drawing/, 'n hold on the vendor drawing').replace(/\.+$/, '') + '.').join(' ');
  const quiet = t => tidy(cut(t).filter(s => !RED.test(s)).join(' '));
  // drawing numbers without the part that is the same on all of them
  const tidy = t => t.replace(/IQ-GMP-\d\d-(CPE1-)?/g, '').replace(/ \((\w+, )?issued for construction\)/gi, '').replace(/\bissued (?=foundation|layout|drawing)/g, '').replace(/\.\.+(?=\s|$)/g, '.');
  return { load, rooms: f => { RL = f; RB = null; }, of, thing, building: n => T ? (hit(T.bd, n || '') || [, ''])[1] : '', brief, split, alerts, quiet, levels, get ready() { return !!T; } };
})();
