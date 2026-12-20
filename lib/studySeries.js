// Winter 2026 teaching series (Dec 10, 2026 – Jan 10, 2027).
// Used by the coach Fellowship Friday / Mindset Monday tabs and the athlete
// Study Notes tab. Scripture is NIV, matching the summer series.

export const WINTER_LABEL = "Winter 2026";

// ─── FELLOWSHIP FRIDAY · Bible study ─────────────────────────────────────────
// Weeks 1–2: David (already taught). Weeks 3–5: studies from the TF Bible Studies library
// (Anthony's own, in his voice, with the exact NLT wording).
export const FF_WINTER_META = [
  { num: 1, title: "David: Giants to Grace", sub: "Taught Dec 11 and Dec 18", weeks: "Weeks 1–2" },
  { num: 2, title: "TF Bible Studies", sub: "From the Monday night studies", weeks: "Weeks 3–5" },
];

export const FF_WINTER = [
  {
    week: 1, series: 1, seriesTitle: "David: Giants to Grace", date: "Fri, Dec 11", title: "Chosen in the Field",
    scripture: "1 Samuel 16:7, 11–13",
    verse: "But the Lord said to Samuel, 'Do not consider his appearance or his height, for I have rejected him. The Lord does not look at the things people look at. People look at the outward appearance, but the Lord looks at the heart.'",
    bigIdea: "God picked the kid nobody invited. Before David ever played in front of a crowd, God saw his heart in the field. What you do when nobody's watching is what God is building on.",
    teaching: [
      { ref: "v7", point: "Scouts look at measurables. God looks at the heart", detail: "Samuel was impressed by Eliab's size, the way recruiters get impressed by height and 40 times. God rejected him. Your stats aren't what God evaluates first." },
      { ref: "v11", point: "Not even invited", detail: "Jesse didn't think David was worth calling in from the sheep. Being overlooked by people doesn't mean you've been overlooked by God." },
      { ref: "v11", point: "Faithful with the sheep", detail: "David was doing the unseen, unglamorous work: protecting sheep, alone, for years. That's where his courage was built. Your offseason is your field." },
      { ref: "v13", point: "Anointed, then sent back to the sheep", detail: "David was chosen and then went back to work. Calling doesn't skip the process. Being chosen is the start of the training, not the end of it." },
    ],
    questions: [
      { q: "When have you been overlooked: recruiting, playing time, a team, a friend group?", a: "Let athletes name it. Most have a story. The point isn't that it didn't hurt; it's that it wasn't the final word." },
      { q: "What do you think God saw in David's heart that his brothers didn't have?", a: "Trust, humility, courage built in private, worship (he wrote songs out there). Character formed when no one was grading him." },
      { q: "What is your 'field', the unseen work nobody claps for?", a: "Early lifts, rehab, film, class, being a good teammate on the scout team. Help them see it as where God builds them." },
      { q: "Why do you think God anointed David and then sent him back to the sheep?", a: "Character has to catch up with calling. God wasn't wasting time; He was preparing a king." },
      { q: "If God looked at your heart this week, what would He find?", a: "Keep it honest and safe. Not to shame anyone, but to invite them to care about the inside as much as the outside." },
    ],
    deepQuestion: "If nobody ever saw your stats again, what would you want to be true about your heart?",
    takeaways: ["God looks at the heart, not the measurables.", "Overlooked by people is not overlooked by God.", "Your unseen work is where God builds you."],
    color: "#8a6d3b", light: "#f6efe3",
  },
  {
    week: 2, series: 1, seriesTitle: "David: Giants to Grace", date: "Fri, Dec 18", title: "Your Goliath",
    scripture: "1 Samuel 17:32–37, 45–47",
    verse: "David said to the Philistine, 'You come against me with sword and spear and javelin, but I come against you in the name of the Lord Almighty, the God of the armies of Israel, whom you have defied.'",
    bigIdea: "David's confidence wasn't in his sling. It came from what God had already done in the field. Remember your lions and bears, and walk toward your giant.",
    teaching: [
      { ref: "v32", point: "Everyone else was frozen", detail: "Forty days of Goliath trash-talking and a whole army too scared to move. Fear spreads through a locker room the same way. So does courage." },
      { ref: "v34–37", point: "Confidence from history", detail: "David points back to the lion and the bear. Real confidence comes from remembering what God has already brought you through, not from hype." },
      { ref: "v38–40", point: "Fight in your own armor", detail: "Saul's armor didn't fit. David used what he'd trained with. Don't try to win as someone else; use the gifts God actually gave you." },
      { ref: "v45–47", point: "The battle is the Lord's", detail: "David still ran at Goliath and still threw the stone. Trusting God isn't passive. You do your part fully and leave the outcome with Him." },
    ],
    questions: [
      { q: "What is your Goliath right now: a competitor, an injury, a class, a fear, an addiction?", a: "Name it specifically. Giants lose some of their power when they're said out loud." },
      { q: "What lions and bears has God already brought you through?", a: "Have athletes list two or three past wins: a comeback, a hard season, a family crisis. That's their evidence." },
      { q: "Where are you trying to wear someone else's armor?", a: "Comparing to a teammate's style, chasing someone else's path, faking a personality. Be who God made you." },
      { q: "Is it wrong to feel scared before a big moment?", a: "No. Courage isn't the absence of fear; it's moving toward the giant anyway. David ran at him." },
      { q: "What would it look like to run toward your giant this week?", a: "Make it practical: the conversation, the rehab session, the honest prayer, asking for help." },
    ],
    deepQuestion: "If the battle really is the Lord's, what are you still trying to carry that's His to carry?",
    takeaways: ["Remember your lions and bears.", "Fight in your own armor.", "Do your part fully. The battle is the Lord's."],
    color: "#8a6d3b", light: "#f6efe3",
  },
  {
    "week": 3,
    "series": 2,
    "seriesTitle": "TF Bible Studies",
    "date": "Fri, Dec 25 (Christmas)",
    "title": "Serving Others Before Yourself",
    "scripture": "Mark 10:45",
    "verse": "For even the Son of Man came not to be served but to serve others and to give his life as a ransom for many.",
    "supVerses": [
      {
        "ref": "Philippians 2:3-4",
        "text": "Don't be selfish; don't try to impress others. Be humble, thinking of others as better than yourselves."
      },
      {
        "ref": "Galatians 5:13",
        "text": "Use your freedom to serve one another in love."
      }
    ],
    "bigIdea": "Greatness in God's kingdom looks nothing like greatness in the world. The world says climb higher, get more, and make sure people know your name. Jesus flipped that completely. He said the greatest among you is the one who serves. Serving is not something you do when it is convenient or when someone is watching. It is who you are becoming — and it starts with the heart, not the act.",
    "teaching": [
      {
        "ref": "Phrase 1",
        "point": "For even the Son of Man came not to be served...",
        "pts": [
          "Jesus had every right to be served. He is God. He created everything. He owed nobody anything.",
          "But He showed up as a servant — not because He had to, but because He chose to.",
          "This is not a suggestion. This is the model He set by how He lived."
        ],
        "co": {
          "lb": "Say this to your students",
          "tx": "If the Creator of the universe showed up to wash feet and give His life away, what does that say about how we should treat the people around us? Serving is not beneath you. It was not beneath Him."
        }
      },
      {
        "ref": "Phrase 2",
        "point": "...but to serve others...",
        "pts": [
          "Service was not a side task for Jesus — it was the whole point of why He came.",
          "Every healing, every meal, every conversation — all of it oriented outward toward others.",
          "Real service is not about what you get out of it. It is about what the other person needs."
        ],
        "co": {
          "lb": "Real-life example",
          "tx": "Think about the difference between doing something nice because you want someone to owe you versus because you genuinely care. Jesus always operated out of the second one. No agenda. No keeping score. Just love in action."
        }
      },
      {
        "ref": "Phrase 3",
        "point": "...and to give his life as a ransom for many.",
        "pts": [
          "The ultimate act of service was the cross. He gave everything so we could have everything.",
          "When you serve, you are putting flesh on the gospel. You are showing people what Jesus looks like."
        ],
        "co": {
          "lb": "Say this to your students",
          "tx": "Every time you put someone else's needs before your own — in the small, quiet, unseen moments — you are walking in the same direction He walked."
        }
      },
      {
        "ref": "Philippians 2:3-4",
        "point": "Supporting verse",
        "detail": "Humility is not thinking less of yourself — it is thinking of yourself less. The moment you walk into a room asking how can I help instead of how can I be seen, everything changes."
      },
      {
        "ref": "Galatians 5:13",
        "point": "Supporting verse",
        "detail": "Freedom is not a license to live for yourself — it is an opportunity to give yourself away. Freedom that only serves yourself is wasted freedom."
      }
    ],
    "questions": [
      {
        "q": "When you hear the word servant what comes to mind — and does it feel like a good thing or a weak thing?",
        "a": "In our culture servant sounds like the bottom of the ladder. But Jesus said it is actually the top. Where did you learn what greatness looks like — and does it match what Jesus taught?"
      },
      {
        "q": "What makes it hard to serve without wanting recognition for it?",
        "a": "We are wired to want to be seen. That is not evil — but it becomes a problem when the need to be seen drives everything we do. If you serve to be seen, the applause is your only reward."
      },
      {
        "q": "Think about someone in your life who serves quietly without making it about themselves. What do you notice about them?",
        "a": "There is usually a peace and groundedness about people who are genuinely oriented toward others. Who comes to mind? What makes them stand out?"
      },
      {
        "q": "What is the difference between serving out of obligation and serving out of love?",
        "a": "Obligation says I have to. Love says I get to. One drains you. The other actually fills you — because you are doing it from the right place."
      },
      {
        "q": "Is there someone God might be asking you to serve right now — and what is making it hard?",
        "a": "This is personal. Give them space to think honestly. Sometimes the person God is calling us to serve is the hardest person to love."
      },
      {
        "q": "How does knowing Jesus served you — at the highest possible cost — change how you think about serving others?",
        "a": "You were served first. Before you ever did anything to earn it. Real service flows out of gratitude for what Jesus already did."
      }
    ],
    "takeaways": [
      "Greatness in God's kingdom is measured by how you serve, not how you shine.",
      "The heart behind the act matters more than the act itself.",
      "You were served first."
    ],
    "takeawayBodies": [
      "Jesus did not come to be impressive. He came to give. That is the model and it is not optional.",
      "Serving to be seen is performance. Serving because you love people is worship. God knows the difference.",
      "Jesus gave His life for you before you ever gave anything back. Let that be the fuel behind every act of service you offer."
    ],
    "color": "#6a5f9e",
    "light": "#eeedf7"
  },
  {
    "week": 4,
    "series": 2,
    "seriesTitle": "TF Bible Studies",
    "date": "Fri, Jan 1 (New Year's Day)",
    "title": "Discipline That Develops You",
    "scripture": "Matthew 6:6",
    "verse": "But when you pray, go into your room, close the door, and pray to your Father in private. Then your Father, who sees everything, will reward you.",
    "supVerses": [
      {
        "ref": "Matthew 6:1",
        "text": "Be careful not to do your acts of righteousness publicly, to be seen by others."
      },
      {
        "ref": "Proverbs 25:28",
        "text": "A person without self-control is like a city with broken-down walls."
      }
    ],
    "bigIdea": "God cares more about your heart than your hype. Real faith grows strongest in private — not on a stage. Who you are when nobody is watching is who you actually are.",
    "teaching": [
      {
        "ref": "Phrase 1",
        "point": "Go into your room, close the door...",
        "pts": [
          "Jesus is describing intentional privacy — a deliberate choice to get alone with God.",
          "This is not about where you pray. It is about why."
        ],
        "co": {
          "lb": "Say this to your students",
          "tx": "The version of your faith that nobody sees is the realest version. What you do in private is who you actually are."
        }
      },
      {
        "ref": "Phrase 2",
        "point": "...pray to your Father in private. Then your Father will reward you.",
        "pts": [
          "Father is personal. Not a performance — a relationship.",
          "God is not impressed by loud prayers. He is moved by honest ones."
        ],
        "co": {
          "lb": "Real-life example",
          "tx": "You can post a verse, show up to church, and look the part — but if there is nothing happening between you and God in private, the public stuff is just a show."
        }
      },
      {
        "ref": "Matthew 6:1",
        "point": "Supporting verse",
        "detail": "The problem is not doing good things — it is doing them to be seen. The same action can be worship or performance depending on why you are doing it."
      },
      {
        "ref": "Proverbs 25:28",
        "point": "Supporting verse",
        "detail": "Self-control is the wall that protects everything inside. Discipline is not a cage. It is a wall that keeps the good things safe."
      }
    ],
    "questions": [
      {
        "q": "What does it mean to have a private faith with God?",
        "a": "Doing things like praying, reading, giving, and obeying even when no one sees you."
      },
      {
        "q": "Why does Jesus warn against showing off your faith?",
        "a": "Because it becomes about image instead of God."
      },
      {
        "q": "What are some reasons students feel pressure to perform spiritually?",
        "a": "Wanting to look holy around friends, social media, trying to impress leaders."
      },
      {
        "q": "Why does God reward things done in secret?",
        "a": "Because it proves your heart is focused on Him."
      },
      {
        "q": "Who are you when nobody is watching?",
        "a": "Let this land. Do not rush past it."
      },
      {
        "q": "What is one private spiritual habit you could start this week?",
        "a": "Pray 3 minutes before bed. Read one chapter a day. Small hidden steps build strong faith."
      }
    ],
    "takeaways": [
      "Real faith shows up in private before it ever shows up in public.",
      "God sees what no one else sees — and He rewards it.",
      "You do not have to perform for God. You just have to be honest with Him."
    ],
    "takeawayBodies": [
      "If your relationship with God only exists around people, it is not rooted deeply.",
      "Attention is temporary. What you do for God alone lasts forever.",
      "Honest prayers beat loud prayers every time."
    ],
    "color": "#6a5f9e",
    "light": "#eeedf7"
  },
  {
    "week": 5,
    "series": 2,
    "seriesTitle": "TF Bible Studies",
    "date": "Fri, Jan 8",
    "title": "Conviction vs. Condemnation",
    "scripture": "Romans 8:1",
    "verse": "So now there is no condemnation for those who belong to Christ Jesus.",
    "supVerses": [
      {
        "ref": "John 16:8 (NIV)",
        "text": "When he comes, he will convict the world about sin, righteousness, and judgment."
      },
      {
        "ref": "Psalm 34:18",
        "text": "The Lord is close to the brokenhearted; he rescues those whose spirits are crushed."
      }
    ],
    "bigIdea": "God does not use shame to change you. Conviction draws you closer to God. Condemnation pushes you away. If a voice leaves you feeling hopeless and stuck — it is not from God.",
    "teaching": [
      {
        "ref": "Phrase 1",
        "point": "So now...",
        "pts": [
          "This is a present promise — not once you fix yourself. Right now.",
          "Grace applies to the person you are today."
        ],
        "co": {
          "lb": "Say this to your students",
          "tx": "You do not have to clean yourself up before God will accept you. So now means exactly that. Right now. As you are."
        }
      },
      {
        "ref": "Phrase 2",
        "point": "There is no condemnation for those who belong to Christ Jesus.",
        "pts": [
          "Condemnation attacks identity. It says you are the problem — not just you made a mistake.",
          "God never speaks to His children that way."
        ],
        "co": {
          "lb": "Real-life example",
          "tx": "There is a difference between a coach who corrects the play and one who says you are the reason we lose. God is the first kind."
        }
      },
      {
        "ref": "John 16:8",
        "point": "Supporting verse",
        "detail": "Conviction is specific. It shows you what needs to change and points you back to God. Conviction says this needs to go. Condemnation says you are hopeless. They do not sound the same."
      },
      {
        "ref": "Psalm 34:18",
        "point": "Supporting verse",
        "detail": "God does not back away when you mess up. He moves toward the brokenhearted. After your worst moment — God is closer, not further."
      }
    ],
    "questions": [
      {
        "q": "What does condemnation usually sound like in real life?",
        "a": "Loud, accusing, repetitive. It focuses on who you are, not just what you did."
      },
      {
        "q": "How is conviction different from condemnation?",
        "a": "Conviction is specific and hopeful. Condemnation is heavy and vague."
      },
      {
        "q": "Why do people confuse shame with God's voice?",
        "a": "Because shame feels intense — and people assume intensity equals truth."
      },
      {
        "q": "What usually happens when someone believes condemnation instead of conviction?",
        "a": "They hide from God, give up, repeat the same mistakes."
      },
      {
        "q": "When you mess up, do you usually run to God or hide from Him?",
        "a": "How you respond after failure reveals what you actually believe about God's heart."
      },
      {
        "q": "What would change if you believed God corrects you because He loves you?",
        "a": "You would stop fearing correction and start trusting it."
      }
    ],
    "takeaways": [
      "God corrects to restore, not to shame.",
      "Conviction brings you closer. Condemnation pushes you away.",
      "Grace does not excuse sin — it empowers change."
    ],
    "takeawayBodies": [
      "If it crushes you and leaves you hopeless — it is not from Him.",
      "Pay attention to where the voice leads you.",
      "Freedom begins when shame ends."
    ],
    "color": "#6a5f9e",
    "light": "#eeedf7"
  }
];

// ─── MINDSET MONDAY ──────────────────────────────────────────────────────────
// Mental toughness: four Mondays over the break. Kevin leads every week.
export const MM_WINTER_META = [
  { num: 1, title: "Mental Toughness", sub: "Winter series", weeks: "Weeks 1–4" },
];

export const MM_WINTER = [
  {
    week: 1, series: 1, seriesTitle: "Mental Toughness", date: "Mon, Dec 14", speaker: "Kevin", type: "kevin", title: "Next Play",
    focus: "What you do in the ten seconds after a mistake decides more games than the mistake itself.",
    scripture: "Proverbs 24:16",
    verse: "for though the righteous fall seven times, they rise again, but the wicked stumble when calamity strikes.",
    bigIdea: "Tough athletes still fall. They just get up faster. Build a reset routine so one mistake never turns into three.",
    teaching: [
      { point: "Mistakes are guaranteed; spirals are optional", detail: "Everyone drops a pass or misses a lift. The problem is the next three plays you lose replaying it in your head." },
      { point: "Build a reset", detail: "Breathe, say a cue word, touch something (tape, jersey), next play. The best athletes rehearse their reset like they rehearse their sport." },
      { point: "Rise again is a promise", detail: "Proverbs says the righteous fall seven times and rise again. Getting back up is part of who you are in God, not just a skill." },
    ],
    questions: [
      { q: "What does your head say right after you make a mistake?", a: "Get honest examples: 'You're trash', 'Coach is done with you'. Name the voice so you can replace it." },
      { q: "What could your reset look like, in under ten seconds?", a: "Have each athlete build one now: a breath, a cue word ('next', 'flush it'), a physical anchor." },
      { q: "Who is someone you've watched bounce back fast? What did they do?", a: "Pros, teammates, parents. Look for the habits behind the bounce-back." },
    ],
    deepQuestion: "What mistake from this year are you still replaying, and what would it take to finally hit 'next play' on it?",
    takeaways: ["Mistakes are guaranteed. Spirals are optional.", "Build and rehearse your reset.", "Fall seven times, rise eight."],
    color: "#6a5f9e", light: "#eeedf7",
  },
  {
    week: 2, series: 1, seriesTitle: "Mental Toughness", date: "Mon, Dec 21", speaker: "Kevin", type: "kevin", title: "Confidence That Doesn't Crack",
    focus: "Confidence built on results rises and falls with every game. Confidence built on preparation and identity holds.",
    scripture: "2 Timothy 1:7",
    verse: "For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline.",
    bigIdea: "Don't wait to feel confident. Earn it in preparation and anchor it in who God says you are, so a bad game can't take it from you.",
    teaching: [
      { point: "Results-based confidence is fragile", detail: "If you only feel confident after a good game, one bad game wipes it out. That's a rollercoaster, not confidence." },
      { point: "Preparation is earned confidence", detail: "You can't fake reps. Every rep you put in over this break is evidence you can point to when doubt shows up." },
      { point: "Power, love, self-discipline", detail: "God didn't give you a timid spirit. Your identity as His is settled before the game starts, win or lose." },
    ],
    questions: [
      { q: "Where does your confidence usually come from?", a: "Stats, coach's approval, social media, a good practice. Notice how much is outside their control." },
      { q: "What preparation could you point to right now as proof you're ready?", a: "If they can't name any, that's the work for this break. Make it concrete." },
      { q: "How would you play differently if your worth wasn't on the line every game?", a: "Freer, more aggressive, less afraid of mistakes. That's the goal." },
    ],
    deepQuestion: "If you lost your spot tomorrow, what would still be true about who you are?",
    takeaways: ["Don't wait to feel confident. Earn it.", "Preparation is proof.", "God gave you power, love and self-discipline, not fear."],
    color: "#6a5f9e", light: "#eeedf7",
  },
  {
    week: 3, series: 1, seriesTitle: "Mental Toughness", date: "Mon, Dec 28", speaker: "Kevin", type: "kevin", title: "Pressure Is a Privilege",
    focus: "Nerves, big moments and anxiety: what's happening in your body and how to stay steady when it counts.",
    scripture: "Philippians 4:6–7",
    verse: "Do not be anxious about anything, but in every situation, by prayer and petition, with thanksgiving, present your requests to God. And the peace of God, which transcends all understanding, will guard your hearts and your minds in Christ Jesus.",
    bigIdea: "Pressure means you're somewhere that matters. Breathe, pray, focus on the next controllable thing, and let God's peace guard your mind.",
    teaching: [
      { point: "Nerves are energy", detail: "A racing heart before a big game is your body getting ready. Call it readiness, not fear, and it starts to work for you." },
      { point: "Breathe to slow it down", detail: "A long exhale (in for four, out for six) calms your nervous system. It's a tool you can use on the line, in the blocks, before a test." },
      { point: "Pray and give thanks", detail: "Paul's answer to anxiety is prayer with thanksgiving. Thankfulness pulls your mind out of 'what if' and into what's true right now." },
    ],
    questions: [
      { q: "What does pressure feel like in your body before a big moment?", a: "Tight chest, shaky hands, stomach. Normalize it; everyone feels it." },
      { q: "What are the things you can control in a pressure moment?", a: "Breath, effort, attitude, focus, preparation. Not the ref, the score or the crowd." },
      { q: "Where does anxiety show up for you off the field?", a: "School, family, the future, social media. Give space. Point them to a counselor or a coach if it's heavy." },
    ],
    deepQuestion: "What are you afraid will happen if you fail, and is that fear actually true?",
    takeaways: ["Pressure means it matters.", "Long exhale. Next controllable.", "Pray, give thanks, and let God's peace guard your mind."],
    color: "#6a5f9e", light: "#eeedf7",
  },
  {
    week: 4, series: 1, seriesTitle: "Mental Toughness", date: "Mon, Jan 4", speaker: "Kevin", type: "kevin", title: "Tough When It's Not Your Turn",
    focus: "The last Monday before campus. The bench, slumps and depth charts, and how to stay locked in when it isn't your season yet.",
    scripture: "Isaiah 40:31",
    verse: "but those who hope in the Lord will renew their strength. They will soar on wings like eagles; they will run and not grow weary, they will walk and not be faint.",
    bigIdea: "Real toughness shows when you're not the starter. Stay ready, serve the team, and trust God with the timing. Your turn is built in the waiting.",
    teaching: [
      { point: "The bench tests your character", detail: "Anyone can work hard when they're playing. What you do as a backup tells your coach, and you, who you really are." },
      { point: "Stay ready so you don't have to get ready", detail: "Opportunities come suddenly: an injury, a coaching change, a blowout. The athletes who were preparing are the ones who take them." },
      { point: "Hope renews strength", detail: "Isaiah says those who hope in the Lord don't burn out. Waiting with hope is different from waiting with bitterness." },
    ],
    questions: [
      { q: "Where are you not getting your turn right now?", a: "Playing time, a role, recognition. Let them be honest about the frustration." },
      { q: "What does a great teammate look like when they're not playing?", a: "Energy on the sideline, full effort on scout team, encouraging the starter. Name specific behaviors." },
      { q: "What will you do this spring to stay ready?", a: "Extra film, conditioning, skill work, sleep. Write down one thing and tell someone." },
    ],
    deepQuestion: "If your turn doesn't come this season, what kind of teammate and person do you still want to be?",
    takeaways: ["The bench reveals character.", "Stay ready so you don't have to get ready.", "Wait with hope, not bitterness."],
    color: "#6a5f9e", light: "#eeedf7",
  },
];

// Short versions for the athlete Study Notes tab.
const brief = (w, takeaway) => ({ week: w.week, title: w.title, scripture: w.scripture, verse: w.verse.split(" … ")[0], takeaway, color: w.color, date: w.date });
export const MM_WINTER_NOTES = MM_WINTER.map((w) => brief(w, w.takeaways[0]));
export const FF_WINTER_NOTES = FF_WINTER.map((w) => brief(w, w.takeaways[0]));
