// Each row contains a source sentence, an independently phrased question, and
// the required answer fragment. The last two questions have no supporting text.
import { makePdf } from './src/demo.js';
import { extractPdf } from './src/pdf.js';
import { answerQuestion } from './src/assistant.js';
const documents = `
Library handbook
Library cards expire every two years.|When do library cards expire?|two years
New members bring a photo ID.|What do new members bring?|photo ID
The reading room opens at noon.|When does the reading room open?|noon
Laptops can be borrowed for four hours.|How long can I borrow laptops?|four hours
Printing costs $2 per booklet.|How much does printing cost?|$2
Study desks are on level three.|Where are the study desks?|level three
The book drop closes at midnight.|When does the book drop close?|midnight
Renewals are available online.|Where are renewals available?|online
Can I print photographs?
Do you sell lunch?

Museum notes
The gallery opens at ten.|When does the gallery open?|ten
Backpacks belong in lockers.|Where do backpacks belong?|lockers
Admission costs $8 per adult.|How much is admission?|$8
The sculpture garden faces east.|Which way does the sculpture garden face?|east
Guided tours last 90 minutes.|How long are guided tours?|90 minutes
Children enter free on Fridays.|When do children enter free?|Fridays
The cafe serves soup.|What does the cafe serve?|soup
Photography requires permission.|What does photography require?|permission
Can I use a tripod?
What is the student discount?

Workshop schedule
Registration ends on Monday.|When does registration end?|Monday
The keynote begins at noon.|When does the keynote begin?|noon
Lunch is served upstairs.|Where is lunch served?|upstairs
Badges display your team name.|What do badges display?|team name
Tickets cost $20 each.|How much are tickets?|$20
The workshop lasts six hours.|How long is the workshop?|six hours
Materials include pencils.|What materials are included?|pencils
Questions go to the host.|Who takes questions?|host
Can I stream the event?
Does parking cost extra?

Orchid care
Orchids prefer indirect light.|What light do orchids prefer?|indirect
Watering occurs weekly.|When is watering done?|weekly
Bark improves drainage.|What improves drainage?|Bark
Healthy roots look green.|What do healthy roots look like?|green
Repotting happens in spring.|When is repotting?|spring
Flowers last eight weeks.|How long do flowers last?|eight weeks
The nursery stocks clay pots.|What does the nursery stock?|clay pots
Mist leaves in the morning.|When should I mist leaves?|morning
Is fertilizer required?
What is the temperature limit?

Studio rental
Studios close at sunset.|When do studios close?|sunset
The hourly rate is $40.|How much is the hourly rate?|$40
Keys are at reception.|Where are keys?|reception
Sessions last two hours.|How long are sessions?|two hours
Tripods are available downstairs.|Where are tripods available?|downstairs
Lighting includes two panels.|What lighting is included?|two panels
Bookings require a deposit.|What do bookings require?|deposit
Cleanup starts at five.|When does cleanup start?|five
Are animals allowed?
Can I hire a photographer?

Train guide
The express leaves at 7:00 a.m.|When does the express leave?|7:00
The platform is beside the river.|Where is the platform?|river
A day pass costs $14.|How much is a day pass?|$14
The journey lasts 35 minutes.|How long is the journey?|35 minutes
Luggage goes overhead.|Where does luggage go?|overhead
Bicycles travel in carriage six.|Where do bikes travel?|carriage six
Tickets are checked onboard.|Where are tickets checked?|onboard
The station closes on Sunday.|When does the station close?|Sunday
Is there WiFi?
Do you provide blankets?

Campus housing
Move-in begins in August.|When does move-in begin?|August
Laundry costs $3 per load.|How much is laundry?|$3
Visitors sign in downstairs.|Where do visitors sign in?|downstairs
Quiet hours begin at ten.|When do quiet hours begin?|ten
Mail arrives every weekday.|When does mail arrive?|weekday
Repairs are booked online.|Where are repairs booked?|online
Leases last nine months.|How long are leases?|nine months
Rooms include a mattress.|What is included in rooms?|mattress
Are pets permitted?
Can rent be paid in cash?

Field survey
The survey began in April.|When did the survey begin?|April
Sampling lasted five days.|How long was sampling?|five days
The team counted 42 nests.|How many nests were counted?|42
Observations used binoculars.|What was used for observations?|binoculars
Records are stored in Dublin.|Where are records stored?|Dublin
Rain delayed the final visit.|What delayed the final visit?|Rain
Maps show migration routes.|What do maps show?|migration routes
Analysis used Python.|What was used for analysis?|Python
Who funded the research?
Were cameras installed?

Bakery menu
Bread costs $4 per loaf.|How much is bread?|$4
Orders close on Tuesday.|When do orders close?|Tuesday
Delivery takes two days.|How long does delivery take?|two days
Pickup is at the counter.|Where do I pick up?|counter
The muffins contain oats.|What do muffins contain?|oats
The pastry chef is Noor.|Who is the pastry chef?|Noor
Classes begin in June.|When do classes begin?|June
The oven runs on gas.|What does the oven run on?|gas
Is coffee available?
What is the wedding package?

Trail information
The trail starts near the bridge.|Where does the trail start?|bridge
The hike lasts three hours.|How long is the hike?|three hours
Maps cost $2 each.|How much are maps?|$2
Rangers wear green badges.|What do rangers wear?|green badges
The lookout faces north.|Which direction does the lookout face?|north
Camping requires permission.|What does camping require?|permission
The gate closes at dusk.|When does the gate close?|dusk
Water is available at camp.|Where is water available?|camp
Can I book a cabin?
Is there a shuttle?
`
  .trim()
  .split('\n\n');
let supported = 0,
  refused = 0;
for (const doc of documents) {
  const [title, ...rows] = doc.split('\n');
  const cases = rows.map((r) => r.split('|'));
  const document = await extractPdf(
    makePdf([0, 4].map((start) => ({ title, text: cases.slice(start, start + 4).map((c) => c[0]) }))),
  );
  for (const [i, [line, question, expected]] of cases.entries()) {
    const q = question || line;
    const result = await answerQuestion({ question: q, document, history: [] });
    const cite = result.claims[0]?.citation;
    if (
      expected &&
      cite?.page === 1 + Math.floor(i / 4) &&
      cite.quote.includes(expected) &&
      line.includes(cite.quote)
    )
      supported++;
    else if (!expected && result.status === 'insufficient' && !cite) refused++;
    else console.log(title, q, '=>', cite?.quote ?? result.status);
  }
}
console.log({ documents: documents.length, supported, refused, total: supported + refused });
if (supported < 70 || refused < 19) process.exitCode = 1;
