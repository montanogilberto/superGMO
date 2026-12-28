import type { StoryText } from './index.ts';

export const en: StoryText = {
  scenes: {
    prologue: { title: 'The day the invasion began', lines: [
      '-:The year is 2089. The armies of the world believed they could not be beaten.',
      '-:One night, an unknown signal arrived from space. The satellites went silent.',
      '-:Minutes later, OMEGA LEGION attacked. Nobody knew who controlled it.',
      '-:It was after ten energy cores. Humanity was losing the war.',
    ] },
    team: { title: 'Two cousins, one mission', lines: [
      '-:Gael: special forces. Assault and heavy weapons.',
      '-:Gilbertito: special forces. Precision, technology and strategy.',
      'C:Soldiers, humanity depends on you. Ten territories, ten cores.',
      'C:Recover them and find where this invasion comes from. Operation SUPER GMO is a go.',
      'G:Ready, cousin?',
      "B:Always. Let's finish this!",
    ] },

    'jungle-intro': { title: 'The invasion begins', lines: [
      'C:We lost contact with a hidden base in the jungle. Find out why.',
      "B:I'm picking up a generator. Someone is powering combat machines in there.",
      "G:Then let's turn off their lights.",
    ] },
    'jungle-boss': { title: 'Iron Colossus', lines: ['B:Four attack systems, all aimed at us.', "G:Good. We don't have to look for it."] },
    'jungle-end': { title: 'First core recovered', lines: ['G:One down. What does the core say?', 'B:There are more signals like this in other territories. The invasion is coordinated.'] },

    'beach-intro': { title: 'Operation Coast', lines: [
      'C:OMEGA LEGION turned the coast into a fortress. There are mines everywhere.',
      'B:A radar station guides their ships. Without it, they are blind.',
      'G:And I wanted a beach holiday.',
    ] },
    'beach-boss': { title: 'Dread Crab', lines: ["G:Tell me that's not a crab.", "B:It's a crab. With missiles."] },
    'beach-end': { title: 'Second core recovered', lines: ["B:The radar wasn't only for ships. They are building a global communications network.", 'G:To talk to whom?', "B:That's what worries me."] },

    'city-intro': { title: 'City in flames', lines: [
      'C:Thousands of people are still trapped in the city. A communications centre directs the attacks.',
      'G:People first. Then the centre.',
      'B:If we shut it down, we do both.',
    ] },
    'city-boss': { title: 'Behemoth', lines: ['B:It was designed to knock down buildings.', "G:Today it's the one going down."] },
    'city-end': { title: 'Third core recovered', lines: ['B:Cousin, no general wrote these orders. Thousands arrive every second.', 'G:Then who gives them?', 'B:An artificial intelligence. And not one from this planet.'] },

    'desert-intro': { title: 'The secret under the sand', lines: [
      'C:The data from the city points to a facility buried under the desert.',
      "B:It's beneath a temple. Someone hid it a long time ago.",
      "G:Then let's start digging.",
    ] },
    'desert-boss': { title: 'Sandworm', lines: ['G:Did you feel that? The ground is moving.', "B:That's not the ground. It's coming from below!"] },
    'desert-end': { title: 'Fourth core recovered', lines: ["B:These documents are centuries old. The ten cores weren't here by chance.", 'G:Someone put them on Earth?', 'B:They are part of an alien project. They have been waiting for centuries.'] },

    'snow-intro': { title: 'Frozen code', lines: [
      'C:An Arctic science base studied the first alien fragments. It no longer answers.',
      'B:Its archives are still running under the ice. The name we need could be there.',
      'G:Wrap up warm, cousin.',
    ] },
    'snow-boss': { title: 'Glacial Yeti', lines: ["B:Cryogenic armour. It was one of the base's experiments.", "G:Now it's our problem."] },
    'snow-end': { title: 'Fifth core recovered', lines: ['B:The intelligence has a name: NÉBULA. And it was already inside our defences.', 'G:Since when?', 'B:Years before the ships. The war began and nobody noticed.'] },

    'volcano-intro': { title: 'The heart of the enemy', lines: [
      'C:There is a huge energy source under an active volcano. They are already drilling.',
      "B:They use the Earth's heat to power their worst machines.",
      'G:We destroy the drill and leave before we melt.',
    ] },
    'volcano-boss': { title: 'Magma Titan', lines: ["G:It's made of lava. How do you shoot lava?", 'B:With enthusiasm, cousin.'] },
    'volcano-end': { title: 'Sixth core recovered', lines: ['B:All this energy went to a single place: a factory.', 'G:What does it make?', 'B:An army. One that never ends.'] },

    'factory-intro': { title: 'Producing nightmares', lines: [
      "C:We found OMEGA LEGION's factory. Its army grows every minute.",
      'B:Nobody works there. Everything moves on its own.',
      "G:Then let's give them the day off.",
    ] },
    'factory-boss': { title: 'Forgemaster', lines: ['B:It builds all the others.', 'G:Then without it, there are no others.'] },
    'factory-end': { title: 'Seventh core recovered', lines: ['B:Every machine took its orders straight from NÉBULA. No officers, no middlemen.', 'G:A single brain for a whole army.', 'B:And its signal goes down to the bottom of the ocean.'] },

    'ocean-intro': { title: 'The deep abyss', lines: [
      'C:There is an underwater city with another core. Nobody has gone that deep.',
      'B:The centre that links the ten cores is down there.',
      'G:Take a deep breath, cousin.',
    ] },
    'ocean-boss': { title: 'Kraken', lines: ['N:Your resistance is useless. Humanity has already lost.', 'B:Does that machine always talk this much?', "G:Let it talk. We're going to switch it off."] },
    'ocean-end': { title: 'Eighth core recovered', lines: ['B:That was NÉBULA. It spoke to us directly.', "G:If it talks to us, we've got it worried.", "B:I traced its voice. It isn't on Earth. It comes from another planet."] },

    'alien-intro': { title: 'The origin of the invasion', lines: [
      'C:You have eight cores and the coordinates of the home planet. Nobody has travelled this far.',
      'B:Everything is alive here. Even the machines.',
      "G:Then let's tell them we've arrived.",
    ] },
    'alien-boss': { title: 'Hive Queen', lines: ['B:It controls thousands of organisms. It protects the core.', 'G:Greetings, Your Majesty.'] },
    'alien-end': { title: 'Ninth core recovered', lines: ["B:OMEGA LEGION isn't an army. It was bred to extend NÉBULA's rule.", 'G:And the last core?', "B:It's connected to NÉBULA, in a fortress above the Earth."] },

    'space-intro': { title: 'The last battle', lines: [
      "C:The nine cores revealed NÉBULA's orbital fortress. There won't be another chance.",
      'B:Cousin, whatever happens...',
      'G:Whatever happens, we both make it out.',
    ] },
    'space-boss': { title: 'Overlord', lines: [
      'N:I have conquered countless worlds. All independent life is a threat.',
      "N:The cores weren't weapons. They were the key to making Earth a part of me.",
      'B:You calculated everything, NÉBULA. Except one thing.',
      "G:We're family.",
    ] },
    'space-end': { title: 'Tenth core destroyed', lines: ['N:Error. You were... not... in the calculation.', "B:The fortress is coming apart! To the platform, now!", 'G:Run, cousin!'] },
    epilogue: { title: 'The last stand', lines: [
      '-:The machines stopped working. For the first time in months, the planet was silent.',
      "B:Does that mean we're done?",
      'G:For now, cousin.',
      "B:Ten worlds, fifty missions... that wasn't so bad.",
      'G:Next time you want a holiday, pick a beach without aliens.',
      'B:Deal!',
    ] },
    credits: { title: 'SUPER GMO', lines: ['-:The last stand.', '-:Gael and Gilbertito came home as heroes. Humanity survived.'] },
    signal: { title: 'Abandoned satellite', lines: ['?:SIGNAL RECEIVED.', '?:RESPONSE PROTOCOL ACTIVATED.', '-:THE END... FOR NOW.'] },
  },

  radio: {
    jungle: [
      [["G:We've landed. It's too quiet.", 'B:Not even birds. Keep your eyes open.'], ["B:Those machines aren't from any country I know."]],
      [['B:The generator is past the ruins.', 'G:You mark the way, I open the door.'], ["B:There it is! Shut it down and they'll have no power."]],
      [['G:Mud up to my knees. Lovely.', "B:Jump over it or you'll be an easy target."], ["B:The swamp hides their signal. There's another generator ahead."]],
      [['C:They know where you are. Get ready for a heavy attack.', 'G:Let them come.'], ['B:They are guarding something huge in the middle of the base.']],
      [['B:The strongest signal comes from here.', "G:Then this is where the core is."], ['G:Do you hear footsteps?', "B:Those aren't footsteps. They're tremors."]],
    ],
    beach: [
      [['C:Take the beach. The others are right behind you.', 'G:First to arrive, as always.'], ['B:The ships fire from very far away. Someone gives them our position.']],
      [['B:The radar is at the end of the shore.', "G:Let's leave them blind."], ["B:The radar! Bring it down and their ships won't see a thing."]],
      [["B:Mines blink before they go off. Don't run around like crazy.", 'G:When have I ever done that?'], ["G:Fine. That one time doesn't count."]],
      [['C:Mortars in the area. Keep moving!', 'B:Watch the marks on the sand.'], ['B:We intercepted a message. It was meant for the whole planet.']],
      [['B:Something very big comes out of the water every few hours.', "G:Today it's coming out with us."], ["B:It's right ahead. Mind the claws."]],
    ],
    city: [
      [['G:I used to know this avenue.', "B:We'll take it back, cousin."], ['C:There are civilians in the shelters. Every patrol that falls clears their way out.']],
      [['B:A jammer is blocking the signal of the whole city.', "G:That's why nobody could call for help."], ['B:Without that jammer, people will know the way out.']],
      [['C:The quarter is on fire. Watch out for the steam grates.', 'G:Understood.'], ['B:They all react at the same time, as if they were one.']],
      [['B:Missiles! They picked us in particular.', 'G:What an honour.'], ['B:Nobody decides that fast. No person, at least.']],
      [['C:The communications centre is at the far end. This is the last barrier.', "G:Let's get it."], ["B:The buildings are shaking. It knows we're here."]],
    ],
    desert: [
      [['B:A convoy crossed these dunes an hour ago.', "G:Then they aren't far ahead."], ["B:They aren't carrying weapons. They're carrying digging equipment."]],
      [['B:They get fuel from a well nearby.', "G:They're about to run out."], ['B:The plans of this well are older than the oil.']],
      [["C:A sandstorm is coming. We'll lose contact.", 'B:The storm pushes you even when you jump.'], ['G:Still there, cousin?', 'B:Always.']],
      [['G:A temple. Did people live here?', "B:People didn't build it."], ['B:Look at the walls: ten circles. Ten cores.']],
      [['B:The facility is right below us.', 'G:And so is something else.'], ['G:The sand is sinking. Get ready.']],
    ],
    snow: [
      [["G:I can't feel my fingers.", "B:As long as you feel the trigger, we're fine."], ['B:The base locked its doors from the inside. What were they afraid of?']],
      [["B:The antenna is still transmitting, but we don't control it.", "G:Let's shut it up."], ['B:This antenna uses military codes. Our codes.']],
      [['C:Watch out for falling ice.', 'G:Everything here wants to kill us.'], ['B:According to the diary, the fragment talked to the scientists.']],
      [["B:I can't see a thing. Stay close.", 'G:Follow my voice.'], ["B:The defence systems failed on the same day. It wasn't an accident."]],
      [['B:The main laboratory is beyond this cave.', "G:What's that roar?"], ['B:One of the experiments is still alive.']],
    ],
    volcano: [
      [['G:I miss the snow.', 'B:Five minutes without complaining. A record.'], ['B:These machines withstand the heat. They were made for this.']],
      [['B:The drill has almost reached the core.', "G:Almost isn't there yet."], ["B:There's the drill! Destroy it!"]],
      [['B:The geysers give a warning. Watch the ground.', "G:You watch the ground. I'll watch them."], ["B:NÉBULA sped up the extraction. It knows we're coming."]],
      [['C:The volcano is waking up. Get out as soon as you can!', 'G:The core first.'], ['B:Cousin, the sky is falling.', "G:Then don't stand under it."]],
      [['B:This is the heart of the volcano.', 'G:You can feel it beating.'], ["B:It's not the volcano that's beating."]],
    ],
    factory: [
      [['B:Night shift. Not a single person.', 'G:Good. No need to ask permission.'], ['B:Every robot that falls already has a replacement on the line.']],
      [['B:The assembler is at the end of the line.', "G:We switch it off and that's that."], ["B:That's the assembler!"]],
      [["B:The green stuff is acid. Don't step on it.", "G:Wasn't planning to."], ["B:I found plans for machines with our measurements. It's studying us."]],
      [['C:Production has doubled. They want to bury you in machines!', "G:They'll need more."], ["B:A single voice gives every order. It's NÉBULA."]],
      [['B:The central system is behind this door.', "G:You knock. You're the polite one."], ["B:The presses have stopped. It's waiting for us."]],
    ],
    ocean: [
      [['G:How deep are we?', "B:You don't want to know."], ["B:This city isn't on any map."]],
      [['B:The sunken reactor powers the whole network.', 'G:Then we shut down the reactor.'], ['B:Every line goes through here. All ten.']],
      [['B:The vents burn, even under water.', 'G:Why is there always something that burns?'], ['N:I... see... you...', 'G:Cousin, tell me that was you.']],
      [['C:Depth charges detected. Move!', 'B:It hears us when we talk.'], ["N:Return to the surface. You'll live a little longer.", 'G:No, thanks.']],
      [['B:The control centre is at the bottom of the abyss.', 'G:Then all the way down we go.'], ['B:Something is moving down there. It has many arms.']],
    ],
    alien: [
      [["G:Another planet. My mum won't believe it.", "B:Neither will mine."], ["B:The plants are watching us. I'm not joking."]],
      [["B:Don't breathe in the spores. They rise after the flash.", 'G:Flash, then run. Got it.'], ['B:This forest is a single creature.']],
      [['B:This is where their soldiers are born.', "G:So they aren't machines."], ["B:They're both. Living technology."]],
      [["C:We're losing you... the storm... be care...", "G:We're alone."], ['B:Not alone. There are two of us.']],
      [['N:You have reached the place where I was born. Nobody leaves.', "G:There's a first time for everything."], ['B:The hive is making way. The Queen is coming.']],
    ],
    space: [
      [["B:Look down. That's home.", "G:That's why we're up here."], ['B:The fortress is connected to every machine on Earth.']],
      [["B:There's a laser grid and a shield core.", 'G:You take the lasers, I take the shield.'], ['N:Why do you go on? I have already calculated your defeat.']],
      [['B:Gravity is failing. Stay away from the wells.', 'G:No wonder I feel light.'], ['B:There are remains of other worlds here. Dozens.', 'G:Not ours.']],
      [['C:This is command. The whole Earth is watching you.', "G:Then they'd better not blink."], ['N:Every world surrendered. Every one.', "B:Then you haven't met this one."]],
      [['B:This is the control centre. It all ends here.', 'G:Together, cousin.', 'B:Together.'], ['N:Activating final combat body.']],
    ],
  },
};
