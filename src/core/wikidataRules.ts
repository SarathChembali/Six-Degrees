/**
 * Which Wikidata facts count as a connection, and how each is explained.
 * Shared by the live checker (browser) and the import script, so both accept exactly the same facts.
 *
 * Templates: {s} = the subject of the Wikidata statement, {o} = its object.
 * A statement "Ronaldo —P54→ Real Madrid" read forwards uses `forward`; read from Real Madrid's side uses `reverse`.
 *
 * Deliberately NOT included: instance of (P31), subclass of (P279), sex or gender (P21), occupation (P106),
 * languages (P1412/P103), continent (P30), religion (P140). They link almost everything.
 * Sport (P641) is included: "tennis" is a hub like a country is, and Federer → tennis → Sinner reads naturally.
 */
export interface PropertyRule {
  type: string;
  reverseType: string;
  forward: string;
  reverse: string;
}

export const ALLOWED_PROPERTIES: Readonly<Record<string, PropertyRule>> = {
  // People
  P27: { type: 'citizen_of', reverseType: 'home_country_of', forward: '{s} is a citizen of {o}.', reverse: '{o} is the home country of {s}.' },
  P19: { type: 'born_in', reverseType: 'birthplace_of', forward: '{s} was born in {o}.', reverse: '{o} is the birthplace of {s}.' },
  P20: { type: 'died_in', reverseType: 'deathplace_of', forward: '{s} died in {o}.', reverse: '{o} is where {s} died.' },
  P69: { type: 'studied_at', reverseType: 'alumni_include', forward: '{s} studied at {o}.', reverse: '{o} counts {s} among its alumni.' },
  P108: { type: 'worked_for', reverseType: 'employed', forward: '{s} worked for {o}.', reverse: '{o} employed {s}.' },
  P26: { type: 'married_to', reverseType: 'married_to', forward: '{s} is or was married to {o}.', reverse: '{o} is or was married to {s}.' },
  P451: { type: 'partner_of', reverseType: 'partner_of', forward: '{s} was in a relationship with {o}.', reverse: '{o} was in a relationship with {s}.' },
  P22: { type: 'child_of', reverseType: 'father_of', forward: "{o} is {s}'s father.", reverse: "{o} is {s}'s father." },
  P25: { type: 'child_of', reverseType: 'mother_of', forward: "{o} is {s}'s mother.", reverse: "{o} is {s}'s mother." },
  P40: { type: 'parent_of', reverseType: 'child_of', forward: '{s} is a parent of {o}.', reverse: '{s} is a parent of {o}.' },
  P3373: { type: 'sibling_of', reverseType: 'sibling_of', forward: '{s} and {o} are siblings.', reverse: '{s} and {o} are siblings.' },
  P166: { type: 'won', reverseType: 'awarded_to', forward: '{s} received the {o}.', reverse: '{o} was awarded to {s}.' },
  P1050: { type: 'had_condition', reverseType: 'affected', forward: '{s} has had {o}.', reverse: '{o} is a condition {s} has had.' },
  P102: { type: 'member_of_party', reverseType: 'party_member', forward: '{s} is a member of the {o}.', reverse: '{o} counts {s} as a member.' },
  P800: { type: 'notable_work', reverseType: 'notable_work_of', forward: '{o} is a notable work of {s}.', reverse: '{o} is a notable work of {s}.' },
  // Sport
  P54: { type: 'played_for', reverseType: 'player', forward: '{s} played for {o}.', reverse: "{o}'s players have included {s}." },
  P286: { type: 'coached_by', reverseType: 'coached', forward: '{s} has been coached by {o}.', reverse: '{o} coached {s}.' },
  P118: { type: 'league', reverseType: 'league_of', forward: '{s} plays in the {o}.', reverse: '{s} plays in the {o}.' },
  P115: { type: 'home_venue', reverseType: 'venue_of', forward: '{s} plays home games at {o}.', reverse: '{o} is the home venue of {s}.' },
  P1344: { type: 'participated_in', reverseType: 'featured', forward: '{s} took part in {o}.', reverse: '{o} featured {s}.' },
  P710: { type: 'featured', reverseType: 'participated_in', forward: '{o} took part in {s}.', reverse: '{o} took part in {s}.' },
  P2522: { type: 'won', reverseType: 'won_by', forward: '{s} won {o}.', reverse: '{s} won {o}.' },
  P1346: { type: 'won_by', reverseType: 'won', forward: '{o} won {s}.', reverse: '{o} won {s}.' },
  P641: { type: 'sport', reverseType: 'sport_of', forward: '{o} is the sport of {s}.', reverse: '{o} is the sport of {s}.' },
  P1923: { type: 'featured', reverseType: 'participated_in', forward: '{o} took part in {s}.', reverse: '{o} took part in {s}.' },
  // Places
  P17: { type: 'located_in', reverseType: 'location_of', forward: '{s} is in {o}.', reverse: '{o} is home to {s}.' },
  P131: { type: 'located_in', reverseType: 'location_of', forward: '{s} is located in {o}.', reverse: '{o} contains {s}.' },
  P276: { type: 'located_in', reverseType: 'location_of', forward: '{s} is located at {o}.', reverse: '{o} is the location of {s}.' },
  P36: { type: 'capital', reverseType: 'capital_of', forward: '{o} is the capital of {s}.', reverse: '{o} is the capital of {s}.' },
  P1376: { type: 'capital_of', reverseType: 'capital', forward: '{s} is the capital of {o}.', reverse: '{s} is the capital of {o}.' },
  P47: { type: 'borders', reverseType: 'borders', forward: '{s} shares a border with {o}.', reverse: '{o} shares a border with {s}.' },
  P159: { type: 'headquartered_in', reverseType: 'headquarters_of', forward: '{s} is headquartered in {o}.', reverse: "{o} is home to {s}'s headquarters." },
  P3842: { type: 'covered_present_day', reverseType: 'former_state', forward: '{s} covered land that is now part of {o}.', reverse: '{s} covered land that is now part of {o}.' },
  P1365: { type: 'replaced', reverseType: 'replaced_by', forward: '{s} replaced {o}.', reverse: '{o} was replaced by {s}.' },
  P1366: { type: 'replaced_by', reverseType: 'replaced', forward: '{s} was replaced by {o}.', reverse: '{o} replaced {s}.' },
  P495: { type: 'from_country', reverseType: 'origin_of', forward: '{s} comes from {o}.', reverse: '{o} is where {s} comes from.' },
  // Organizations
  P112: { type: 'founded_by', reverseType: 'founded', forward: '{s} was founded by {o}.', reverse: '{o} founded {s}.' },
  P169: { type: 'led_by', reverseType: 'leads', forward: '{o} is or was CEO of {s}.', reverse: '{o} is or was CEO of {s}.' },
  P488: { type: 'chaired_by', reverseType: 'chairs', forward: '{o} is or was chair of {s}.', reverse: '{o} is or was chair of {s}.' },
  P463: { type: 'member_of', reverseType: 'has_member', forward: '{s} is a member of {o}.', reverse: '{o} counts {s} among its members.' },
  P361: { type: 'part_of', reverseType: 'includes', forward: '{s} is part of {o}.', reverse: '{o} includes {s}.' },
  P749: { type: 'parent_org', reverseType: 'subsidiary', forward: '{s} belongs to {o}.', reverse: '{o} owns {s}.' },
  P127: { type: 'owned_by', reverseType: 'owns', forward: '{s} is or was owned by {o}.', reverse: '{o} owns or owned {s}.' },
  P1056: { type: 'makes', reverseType: 'made_by', forward: '{s} makes {o}.', reverse: '{o} is made by {s}.' },
  P176: { type: 'made_by', reverseType: 'makes', forward: '{s} is made by {o}.', reverse: '{o} makes {s}.' },
  P6: { type: 'led_by', reverseType: 'leads', forward: '{o} is or was head of government of {s}.', reverse: '{o} is or was head of government of {s}.' },
  P35: { type: 'led_by', reverseType: 'leads', forward: '{o} is or was head of state of {s}.', reverse: '{o} is or was head of state of {s}.' },
  // Creative works
  P161: { type: 'features_actor', reverseType: 'acted_in', forward: '{s} stars {o}.', reverse: '{o} acted in {s}.' },
  P57: { type: 'directed_by', reverseType: 'directed', forward: '{s} was directed by {o}.', reverse: '{o} directed {s}.' },
  P58: { type: 'written_by', reverseType: 'wrote', forward: '{s} was written by {o}.', reverse: '{o} wrote {s}.' },
  P50: { type: 'written_by', reverseType: 'wrote', forward: '{s} was written by {o}.', reverse: '{o} wrote {s}.' },
  P86: { type: 'composed_by', reverseType: 'composed', forward: '{s} was composed by {o}.', reverse: '{o} composed {s}.' },
  P175: { type: 'performed_by', reverseType: 'performed', forward: '{s} was performed by {o}.', reverse: '{o} performed {s}.' },
  P170: { type: 'created_by', reverseType: 'created', forward: '{s} was created by {o}.', reverse: '{o} created {s}.' },
  P144: { type: 'based_on', reverseType: 'inspired', forward: '{s} is based on {o}.', reverse: '{o} inspired {s}.' },
  P4969: { type: 'adapted_into', reverseType: 'based_on', forward: '{o} is based on {s}.', reverse: '{o} is based on {s}.' },
  P921: { type: 'about', reverseType: 'subject_of', forward: '{s} is about {o}.', reverse: '{s} is about {o}.' },
  P840: { type: 'set_in', reverseType: 'setting_of', forward: '{s} is set in {o}.', reverse: '{s} is set in {o}.' },
  P915: { type: 'filmed_in', reverseType: 'filming_location_of', forward: '{s} was filmed in {o}.', reverse: '{s} was filmed in {o}.' },
  P272: { type: 'produced_by', reverseType: 'produced', forward: '{s} was produced by {o}.', reverse: '{o} produced {s}.' },
  P674: { type: 'features_character', reverseType: 'character_in', forward: '{o} is a character in {s}.', reverse: '{o} is a character in {s}.' },
  P1441: { type: 'appears_in', reverseType: 'features', forward: '{s} appears in {o}.', reverse: '{o} features {s}.' },
  // "Said to be the same as": Mars and Ares, Jupiter and Zeus, and other equivalents across cultures.
  P460: { type: 'same_as', reverseType: 'same_as', forward: '{s} is identified with {o}.', reverse: '{o} is identified with {s}.' },
  P138: { type: 'named_after', reverseType: 'namesake_of', forward: '{s} is named after {o}.', reverse: '{o} is the namesake of {s}.' },
  // Space
  P397: { type: 'orbits', reverseType: 'orbited_by', forward: '{s} orbits {o}.', reverse: '{o} is orbited by {s}.' },
  P398: { type: 'orbited_by', reverseType: 'orbits', forward: '{o} orbits {s}.', reverse: '{o} orbits {s}.' },
  P61: { type: 'discovered_by', reverseType: 'discovered', forward: '{s} was discovered or invented by {o}.', reverse: '{o} discovered or invented {s}.' },
};

export const ALLOWED_PROPERTY_IDS: readonly string[] = Object.keys(ALLOWED_PROPERTIES);

/**
 * Editions. Each year of a recurring event is its own Wikidata item ("2003 Wimbledon Championships"),
 * and results are recorded on those, often on a sub-event ("… – men's singles"). So an edition, or a
 * part of one, counts as the event: Federer won the 2003 men's singles → Federer won at Wimbledon.
 *
 * How Wimbledon-style editions point at their event:
 *  P3450 sports season of (2014 FIFA World Cup → FIFA World Cup), P179 part of the series, or
 *  P31 instance of (2003 Wimbledon Championships → Wimbledon Championships), counted only when the item
 *  also has a previous or next edition (P155/P156): otherwise "instance of" is just a type like "film".
 */
export const EDITION_RELATIONS = ['P3450', 'P179', 'P31'] as const;
export type EditionRelation = (typeof EDITION_RELATIONS)[number];
/** Facts that carry over from an edition to its event: winning and taking part. */
export const EDITION_PROPERTIES: readonly string[] = ['P2522', 'P1346', 'P1344', 'P710', 'P1923'];

/**
 * "Roger Federer won 2003 Wimbledon Championships – men's singles. That was part of the 2003 Wimbledon
 * Championships, an edition of the Wimbledon Championships."
 * Without a statement, the item itself is the edition (or part of one): "2014 FIFA World Cup is an
 * edition of the FIFA World Cup."
 */
export function explainViaEdition(
  statement: { property: string; direction: 'forward' | 'reverse'; subjectName: string; objectName: string } | null,
  eventName: string,
  editionName: string,
  seriesName: string,
): { type: string; explanation: string } | null {
  const ofSeries = eventName === editionName ? `an edition of ${seriesName}` : `part of ${editionName}, an edition of ${seriesName}`;
  if (!statement) return { type: 'edition_of', explanation: capitalise(`${eventName} is ${ofSeries}.`) };
  const base = explain(statement.property, statement.direction, statement.subjectName, statement.objectName);
  if (!base) return null;
  return { type: `${base.type}_at_edition`, explanation: `${base.explanation} That was ${ofSeries}.` };
}

/**
 * Qualifiers that hedge a statement: nature of statement (P5102: "de facto", "disputed", …) and
 * sourcing circumstances (P1480: "allegedly", "possibly", …). Statements other than Wikidata's
 * preferred one don't count when they carry one: France's capital "London (de facto, 1940–42)".
 */
export const HEDGING_QUALIFIERS: readonly string[] = ['P5102', 'P1480'];

/**
 * SPARQL for statement ?st (bound by the caller): counts unless deprecated, or hedged without being
 * the best-ranked statement. Shared by the live check and the import.
 */
export const COUNTED_STATEMENT_FILTER =
  'FILTER NOT EXISTS { ?st wikibase:rank wikibase:DeprecatedRank } ' +
  `FILTER(EXISTS { ?st a wikibase:BestRank } || NOT EXISTS { ?st ${HEDGING_QUALIFIERS.map((q) => `pq:${q}`).join('|')} ?hedge })`;

/**
 * Former states. A country today counts as having done what the states it grew out of did:
 * Germany took part in World War II because Nazi Germany did. Only for taking part in things and
 * belonging to alliances: Germany is not "in" Auschwitz just because Nazi Germany once held it.
 */
export const FORMER_STATE_PROPERTIES: readonly string[] = ['P1344', 'P710', 'P1923', 'P463'];

/**
 * How a former state relates to today's country, as Wikidata records it:
 * former —P3842→ country (located in present-day), former —P1366→ country (replaced by),
 * or country —P1365→ former (replaces).
 */
export const FORMER_STATE_RELATIONS = ['P3842', 'P1366', 'P1365'] as const;
export type FormerStateRelation = (typeof FORMER_STATE_RELATIONS)[number];

/** "Nazi Germany took part in World War II. Nazi Germany covered land that is now part of Germany." */
export function explainViaFormerState(
  statement: { property: string; direction: 'forward' | 'reverse'; subjectName: string; objectName: string },
  relation: FormerStateRelation,
  formerName: string,
  countryName: string,
): { type: string; explanation: string } | null {
  const base = explain(statement.property, statement.direction, statement.subjectName, statement.objectName);
  if (!base) return null;
  const how =
    relation === 'P3842' ? `${formerName} covered land that is now part of ${countryName}.` : `${countryName} succeeded ${formerName}.`;
  return { type: `${base.type}_as_former_state`, explanation: `${base.explanation} ${capitalise(how)}` };
}

/** How an entity reads inside a sentence: "the United Kingdom", "Zeus". */
export function phrase(entity: { name: string; the?: boolean }): string {
  return entity.the ? `the ${entity.name}` : entity.name;
}

/** Builds the explanation sentence. Pass names already run through phrase(); the sentence is capitalised. */
export function explain(
  propertyId: string,
  direction: 'forward' | 'reverse',
  subjectName: string,
  objectName: string,
): { type: string; explanation: string } | null {
  const rule = ALLOWED_PROPERTIES[propertyId];
  if (!rule) return null;
  const template = direction === 'forward' ? rule.forward : rule.reverse;
  return {
    type: direction === 'forward' ? rule.type : rule.reverseType,
    // "…played for Manchester United F.C." — a name ending in a full stop doesn't get a second one.
    explanation: capitalise(template.replaceAll('{s}', subjectName).replaceAll('{o}', objectName)).replace(/\.\.$/, '.'),
  };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
