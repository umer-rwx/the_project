persona: grad-researcher
vocab: thesis, writing, fieldwork, field-work, stats, statistics, r-code, reading-group, teaching, conference, grants, funding, garden, birds
topic thesis: progress on my dissertation | feedback from my supervisor on chapters
topic wetland-survey: counting birds at the marsh | trips to the study site
topic stats-analysis: which model to fit to the count data | trouble with my regression results
topic reading-group: papers we discussed with the lab | journal club notes
topic teaching: undergraduates I teach | marking and running seminars
topic conference: presenting my work at a meeting | academic travel and networking
topic grants: applying for research money | budget and funding proposals
topic allotment: growing vegetables | jobs to do on my plot

# Chapter 2 outline
@ thesis | thesis, writing | plan for the methods part of my dissertation
Order I agreed with Ingrid: study area, survey design, detection probability, covariates, limitations. Roughly 8k words, no more. The map goes first because nobody can follow anything until they know where the pools are.

Detection deserves its own section, the examiner from Leeds works on precisely that. Put the pilot season in an appendix.

Still missing: permit numbers, table of visit dates, justification for the 200 m radius. Write the boring paragraphs first on low energy days and save the argument for mornings.

# Supervision 12 Oct
@ thesis | thesis | professor says my argument is buried
Ingrid read the intro on the train. Main comment: the actual question turns up on page 6, move it to page 1. Too much throat clearing about global decline, everyone knows. She likes the water level idea, wants it to be the spine of the whole thing.

Cut the section on policy or make it a proper discussion point. Stop writing "it is interesting to note".

Agreed: new intro by the 26th, two figures for chapter 3, and I take a real weekend off. She noticed I look tired. Fair.

# Writing routine that holds up
@ thesis | writing | how to produce words every day without panic
90 minutes before email, phone in the other room, stop mid sentence so there's somewhere to start tomorrow. Target is 400 words, not a masterpiece. On bad days I edit captions or fix references, it still counts.

Tracked it for five weeks: 21 of 25 days done, about 9,300 words, of which maybe six thousand survive. The afternoons are useless for prose so that's when I do code and admin.

What breaks it: meetings at 9, and reading the news first. Use the plan from [[Chapter 2 outline]] so I never face a blank page.

# Reference manager mess
@ thesis | | citations duplicated and broken before submission
Zotero has 1,140 items and at least 90 are the same thing twice. Merged by DOI first, then title by eye. Half of the grey literature has no year, so it prints as n.d. and looks sloppy.

The Word plugin corrupted the bibliography when I pasted from the old draft. Fix: unlink the pasted text, reinsert properly. Keep one master doc only!!

University style wants initials after surname, journal names in full. Back up the library folder weekly, not just the sync. Spent a whole Thursday on this, never again.

# Timeline to submission
@ thesis | thesis | months left until I hand everything in
Funding stops end of September, so working backwards: full draft to Ingrid 1 July, comments back by 20 July, final figures and formatting in August, print and submit by 12 Sept. Leaves about two weeks of slack, which will vanish.

Chapter 3 is the risk since the models aren't settled. Chapter 5 is mostly thinking, can't be rushed but can't be started without 3 either. The one on methods is closest, see [[Chapter 2 outline]].

Viva roughly three months later. External still to be nominated, the form takes six weeks, do it in May.

# Dawn count at North Pool
@ wetland-survey | fieldwork, birds | early morning trip with lapwings in fog
On site 05:10, fog until nearly seven so the first two point counts are probably worthless for distance. 2 degrees, no wind. Lapwing 34, redshank 11, snipe 3 (heard drumming), one bittern booming from the reedbed!! First this year.

Cattle had got in through the broken gate by point 6 and flushed everything, marked as disturbed. Repeat it on Thursday if the forecast holds.

Wet to the knee crossing the ditch, the plank has gone. Bring a new one. Thermos leaked into the clipboard bag.

# Kit list for the marsh
@ wetland-survey | field-work | what to pack before going out on site
Scope and tripod, bins, spare batteries, GPS, recording sheets printed on waterproof paper plus two pencils because pens die in the cold. Range finder. Waders and the repair patch. Whistle, first aid kit, charged phone, and the laminated permission letter since the farmer's brother never remembers me.

Text Jonas the grid ref and expected return time, every single time. If no message by noon he calls.

Dry socks in the car. Flask, double the food I think I need. Head torch for the walk in, red light mode.

# Water level loggers
@ wetland-survey | fieldwork | sensors in the ground recording depth each hour
Six pressure loggers in dipwells, reading every 60 minutes, plus one in the shed for air pressure so it can be subtracted. Download every eight weeks with the optical cable, which is fussy and hates moisture.

No. 4 gave a flat line from 3 March, either it's clogged with silt or the battery went. Pulled it, cleaned it, put it back, seems ok for now. Measure by hand with the tape on each visit as a check, and note the time to the minute.

Datum: top of pipe, NOT the ground, I got that wrong in year one.

# Nest camera results
@ wetland-survey | birds | what is eating the eggs at night
Eight cameras over 23 wader nests. Fourteen hatched, six were predated, three trampled by cows. Of the six: fox four times, always between 1 and 4 am, one badger, one crow in full daylight looking very pleased with itself.

Nests nearer the dry bank did worse, which fits the idea that high water keeps mammals off. Tiny sample though, so don't oversell it. Compare with depth from [[Water level loggers]].

Infrared flash didn't seem to bother the sitting birds. 11,000 images of grass moving, must automate that.

# Access problems with the farmer
@ wetland-survey | | landowner unhappy about us crossing his field
Mr Haddon stopped me at the gate, fairly cross. Somebody left it open last week and fourteen heifers ended up on the road. It wasn't us, but he doesn't care and I understand why. Apologised anyway, brought cake on Wednesday, which helped a lot.

New arrangement: park by the barn and not on the verge, ring the evening before, no visits during silage cutting in late May. He'd like a copy of the results in plain English, and honestly he should get one.

Tell everyone on the team incl. the two volunteers.

# Poisson or negative binomial
@ stats-analysis | stats, r-code | variance much bigger than mean in my data
Dispersion came out as 4.7 and for a Poisson it ought to be near 1. So standard errors would be far too small and everything looks significant. Negative binomial adds a parameter for the extra spread, and AIC drops by 210, which isn't subtle.

Quasi-Poisson is an option too but then there's no likelihood, so no AIC comparisons.

Check whether the overdispersion is real or just one missing covariate, e.g. the site with the huge winter flock. Code is in 03_models.R, glm.nb from MASS or glmmTMB.

# Random effects explained to myself
@ stats-analysis | statistics | repeated visits to same place are not independent
I went to each of 18 pools ten times, so it's not 180 separate facts. Pools differ for reasons I never measured. Give each one its own intercept, drawn from a common distribution, and the model knows the visits belong together.

Year as random? Only three levels, too few to estimate a variance, so put it as fixed. Martin was firm on this.

Shrinkage: places with few data get pulled towards the average, and that's a feature. Report variance components, not only the p values. Goes with [[Poisson or negative binomial]].

# Too many zeros
@ stats-analysis | stats | empty surveys where no animals were seen
41% of the snipe counts are 0. Two ways to get one: the species truly isn't there, or it was sat in the rushes and I missed it. Those are different things and ought to be modelled separately.

Options: zero inflated, hurdle, or a proper occupancy / N-mixture model using the repeat visits. The last suits my design and gives detection probability as well, approx 0.35 per visit for snipe which is depressing.

DHARMa test first though, perhaps plain NB already copes. Don't reach for the fancy thing before checking.

# ggplot figure settings
@ stats-analysis, thesis | r-code | making graphs look consistent for print
One theme file, sourced everywhere: theme_classic, base size 11, axis text 9, no gridlines. Colours from viridis so it survives greyscale printing and colourblind readers. Width 160 mm for full page, 80 for single column, 300 dpi, save as pdf where possible.

Show raw points behind the fitted line, always. Ribbon = 95% interval, say so in the caption. y axis starts at zero for counts.

Stop fiddling with fonts at 11pm. Ingrid wanted panel labels a, b, c in the top left corner.

# Model won't converge
@ stats-analysis | | fitting keeps failing with a warning about eigenvalues
"Model failed to converge with max|grad| = 0.08". Panicked, then went through the list. Scale the continuous predictors (depth in mm against proportion of rush cover was the culprit, wildly different sizes). Try a different optimiser, bobyqa. Drop the random slope, with 18 groups it's asking too much.

After scaling it ran in four seconds and the estimates barely moved. So it was numerical not biological.

Write down the version of every package. Restart the session before believing anything. See also [[Random effects explained to myself]].

# Reading group: occupancy paper
@ reading-group | reading-group | classic article on species you might have missed
We did MacKenzie 2002. Central point: not seeing something is not the same as it being absent, and if you go back several times you can estimate both at once. Very clean, only 8 pages, why can't all papers be like this.

Discussion: closure assumption, is it realistic for mobile animals over a season? Jonas says you can read it as "use" and not presence. Mei asked how many repeats are sufficient, answer is at least three when detection is low.

Directly relevant for me, cite in chapter 2. Next week Mei picks.

# Reading group: rewilding debate
@ reading-group | reading-group | argument over letting land go back to nature
Two opinion pieces, one evangelical, one grumpy. The room split about evenly. For: cheap, self sustaining, public loves it. Against: vague goals so you can't ever fail, and some rare species need constant grazing and cutting by people.

Lucia made the best point, that who lives there matters and neither author asked them. Beavers took up twenty minutes, as usual.

I ended up in the middle, "set a direction, not an endpoint". Good material for a seminar with second years, they'd enjoy fighting over it.

# How to read a paper quickly
@ reading-group | | getting the gist of articles in fifteen minutes
Martin's method. First pass: title, abstract, figures, last paragraph of the intro. Then write down in one sentence what they claim. Only then decide whether to carry on, and most of the time the answer's no.

Second pass: methods, with the question "would I believe this if I disliked the result?". Third pass only for those I'll build on.

Notes go straight in the template: claim, evidence, doubt, use for me. Five lines. I've stopped highlighting, it only feels like work. Use it for [[Reading group: occupancy paper]] style sessions.

# Reading group: replication in ecology
@ reading-group | reading-group, statistics | studies that cannot be repeated by others
Survey of several hundred ecologists, and a majority admitted to leaving out non significant results or rounding p values. Not fraud, just habits. Uncomfortable silence round the table, then everybody confessed something small.

What we might do: write the analysis plan before looking, share code along with the data, report effect sizes, keep a log of each model tried. Preregistering field studies is awkward since weather wrecks plans, though a time stamped doc is better than nothing.

I'm going to put mine on OSF this month. Holding myself to it here.

# Lab meeting rota and snacks
@ reading-group | | whose turn to choose article and bring biscuits
Wednesdays 4pm, room 2.14, the projector needs the old adaptor. Order this term: Mei, Jonas, me, Lucia, Martin, then loop round. Chooser sends the pdf by Friday and opens with a five minute summary, no slides.

Snack person is whoever chose the week before. Lucia can't have nuts, please read labels. Last time there were three packets of the same custard creams.

Rule we agreed: start with something good about the paper before tearing it apart. Finish at five, actually finish. Pub optional, see [[Reading group: rewilding debate]] for why that is dangerous.

# Seminar plan: food webs
@ teaching | teaching | activity where students build who eats whom
50 minutes, 22 second years. Start with 5 mins: what did you have for breakfast, draw the chain back to the sun. Then cards with 20 pond species, groups of four lay out the links using string on the floor. Remove one species, and see what falls over.

They got loud, in a good way. The pike always gets blamed for everything. Finish by asking what the diagram can't show: strength of links, seasons, parasites.

Bring more string and tape. Last year's group needed longer for the cards, so cut the recap.

# Marking 60 lab reports
@ teaching | teaching | grading essays fairly without losing my mind
Twelve minutes each, ten per sitting, then walk round the block. Read three first without giving any numbers so I know the range. Then use the rubric: question 10, methods 20, results 30, discussion 30, presentation 10.

Same faults over and over: "proves", graphs without units, conclusion unrelated to results. Made a comment bank with ten snippets and it saved hours.

Re-mark the first five at the end since I'm always harsher when fresh. Deadline to return is the 18th, moderation sample of six goes to Martin.

# Quiet seminar group
@ teaching | | nobody speaks when I ask the class something
Friday group of 14, total silence, all looking at their shoes. Asked Lucia, who has done this for years. Her tips: wait longer than is comfortable, count to ten. Let them write for two minutes first, then pairs, then the room. Don't answer your own question.

Tried it and by week 4 half were talking. Name cards helped, so does sitting down instead of looming at the front.

One student emailed to say she likes to be warned before being called on. Easy to do, should have thought of that. Contrast with [[Seminar plan: food webs]], never an issue there.

# Extensions and worried students
@ teaching | teaching | someone upset asked for more time on coursework
Had a second year in tears after class, family illness, three deadlines in one week. Not my job to judge evidence, and also not my job to be a counsellor. What I do: listen, be kind, send the link for mitigating circumstances, and tell her personal tutor with her permission.

I can't grant extra days myself, only the office can, up to 7 without paperwork. Wellbeing has same day slots if you ring at nine.

Followed up by email the next morning. She got the extension. Write down what was said and when.

# Field course risk assessment
@ teaching, wetland-survey | teaching, fieldwork | safety paperwork for taking a class outdoors
Taking 30 first years to the marsh in May. Hazards: deep water, ticks, sun, cattle, one narrow road, somebody's forgotten inhaler. Ratio has to be 1 staff to 10. Need two first aiders, me and Jonas.

Form has to be in six weeks ahead or insurance isn't valid. Collect medical info and emergency contacts in confidence. Every group has a phone and knows the meeting place by the hide.

Wellies: the dept has 25 pairs, mostly size 9 for reasons unknown. Plan B in heavy rain is the museum. Tell the farmer.

# Abstract for Lisbon
@ conference | conference, writing | short summary submitted to the european meeting
250 words, due 31 Jan. Draft: Managers raise water levels to help breeding waders but how high is enough? We counted birds at 18 pools across three seasons, with hourly depth. Nest survival rose with depth up to around 20 cm and then levelled off. Keeping water high through May matters more than in March.

Lucia says put the number in the title. Ask for a talk but tick "poster accepted" as well.

Student rate is cheaper if I join the society first, £35. Ingrid needs to approve the author order.

# Talk rehearsal notes
@ conference | conference | practising my slides and running over time
12 minutes plus 3 for questions. First go was 17. Cut the literature slide and the second map, nobody will miss them. One idea per slide, big photo, hardly any text.

Jonas: I say "sort of" constantly and look at the laptop. Mei: explain the curve slowly, point to the axes, then say what it means. Put the result at minute 2, not at 11.

Likely questions: what about predators, why 200 m, does it apply elsewhere. Have a spare slide for each. Content follows the [[Abstract for Lisbon]] quite closely.

# Poster printing
@ conference | | large sheet to hang up, fabric or paper
A0 portrait, check since some venues only take that way up. Print services need 3 working days and a pdf with fonts embedded. Fabric is £42 and folds in a suitcase, paper is £24 but then there's the stupid tube on the plane. Going for fabric.

Layout: title readable from five metres, main finding in huge letters in the middle, three figures, QR code to the preprint. Under 300 words in total.

Saw a great one last year with nearly nothing on it and it had a queue all evening. Take drawing pins, they always run out.

# People I met in Lisbon
@ conference | conference | contacts from the event to follow up with
Sofia Almeida, runs a salt pan project near Aveiro, has ten years of nest data and wants to compare. Email her first! Henk from the Dutch institute, sceptical about my depth threshold, good questions, offered to share his code. A woman from the RSPB whose card I have lost, she mentioned a job coming up in autumn.

Also drank coffee with the editor, who said they'd welcome a short methods piece.

Write to all of them this week with one specific thing each. Waiting a month makes it awkward. Came from the talk, see [[Talk rehearsal notes]].

# Lisbon expenses claim
@ conference | conference, funding | getting reimbursed for flights and hotel
Flight 164, hotel 4 nights at 88, registration 240, airport metro 3.30, poster 42. Meals are per diem 35 a day and no receipts needed, but the dinner on the last night isn't claimable as it was included, which I only found out later.

Claim inside 30 days. Form wants the cost code (ask Priscilla) and the exchange rate printed from the day of purchase. Society travel bursary covers 300, the department does the rest up to 500.

Scan everything tonight, the hotel receipt is already fading. Total comes to about 840.

# Small grant draft
@ grants | grants, writing | asking a charity for cash for more sensors
British Ornithologists fund, max £2,500, closes 1 March. Asking for four extra loggers (4 x 310), travel for 20 visits, and camera batteries. Two pages only.

Opening line should say what they get, not what I want. "Waders are losing nests; this will tell managers how much water stops it". Then design, then timetable, then cost table.

Success rate was about one in four last year. Referee: Ingrid, plus someone outside the uni. Let Martin read it since he was on the panel. Leave a whole week for the finance office.

# Budget justification
@ grants | grants, funding | explaining every cost line to the panel
Every line needs a why. Not "travel £900" but 20 return trips x 100 miles x 45p. Equipment under 10k doesn't need three quotes. Consumables: batteries, desiccant, waterproof paper.

Staff time: my own can't be charged, but a casual assistant for 15 days at grade 4 can, and don't forget on-costs which add about 22%. No contingency line allowed, so build prices on the high side, honestly.

VAT!! Forgotten last time and I was 20% short. Finance has to sign off the sheet, they like it in their template. Belongs with [[Small grant draft]].

# Rejection from the society
@ grants | | they turned down my application and why
Not funded. Scored 4, 4, 2 out of 5. Reviewer two thinks the sample's too small to say anything and that the outcomes are "incremental". Stung for a day or so. Went for a swim, reread it, and he has a point about the power analysis.

The other two were warm, "timely and well designed". Feedback says resubmission is welcome in the autumn round.

To change: add simulation showing what 18 sites can detect, name a partner who'll use it, shorten the background. Ingrid has a folder of forty of these. Comforting actually.

# Fellowship ideas after the PhD
@ grants | funding, grants | money to keep doing research next year
Options: Leverhulme early career (3 yrs, needs 50% match from the host), Marie Curie (have to move country, deadline in Sept, Sofia in Portugal could host), NERC independent fellowship, too early for me I think.

Need a project that's clearly mine and not a chapter 6 of Ingrid's work. Rough idea: do artificial wetlands act as traps during drought? Use satellite data over ten yrs.

Want at least two papers out before applying. Talk to the research office in April, they run a writing retreat. Plan B: the consultancy job.

# Impact statement wording
@ grants | grants | who benefits from the research in plain language
Panel wants to know what changes as a result. Avoid "will inform policy", everybody writes that. Name people: the warden at the reserve decides the sluice setting each April, and at present she goes by gut feeling. A one page chart with depth against nest success would let her choose.

Second group: farmers in stewardship schemes, paid for wet features without any target depth.

Evidence of demand: quote from her email (ask permission). How we'd measure it: are they using it 12 months later? Goes in section 5 of [[Small grant draft]].

# Plot 14 first year plan
@ allotment | garden | what goes where in my vegetable beds
Half of it is couch grass so be realistic: clear two beds, cover the rest in cardboard and black plastic until spring. Bed one: potatoes, they break up the soil. Bed two: broad beans now, courgettes after. Rhubarb along the fence, it's already there and looks immortal.

Rent £46 a year, water's on from April to October. Committee inspects in June and wants 50% cultivated.

Neighbour Beryl has been there 31 years and says don't dig when it's wet. She gave me a bag of raspberry canes too. Lovely.

# Slugs versus lettuce
@ allotment | garden | stop pests eating my salad seedlings
Went down on Sunday, 24 little plants, came back on Tuesday to 5 stumps. Beer traps caught a dozen but there's an endless supply. Copper tape does nothing as far as I can tell. Eggshells, also a myth.

What has worked: start them indoors until they're sturdy, go round with a torch at dusk and pick them off, keep the edges cut short, water in the morning and not the evening. Nematodes are good but £14 a go.

Beryl grows hers in hanging baskets. Genius. Frogs would help so maybe a washing up bowl pond.

# Compost going slimy
@ allotment | | heap smells bad and isn't rotting properly
Wet, stinks of ammonia, and no heat at all. Too much grass and kitchen peelings, not enough brown stuff. Needs about half and half by volume: cardboard torn up, straw, dead leaves, shredded drafts of chapter one (very satisfying).

Turn it every two weeks to let air in. Cover with old carpet to keep rain off. Should feel like a wrung out sponge.

No cooked food or we get rats, the committee sent a letter around. Ready in six months if hot, a year if I'm lazy. It'll be a year. For the beds in [[Plot 14 first year plan]].

# Tomato blight
@ allotment | garden | brown spots killed the whole crop in august
Two warm wet days and it went through the lot. Brown patches on the leaves, dark streaks on the stems, then the fruit turns leathery. Eleven plants gone in a week. Potatoes two plots along had it first, the spores blow in.

Nothing cures it. Bin or burn the plants, don't compost them. Green ones that looked clean got made into chutney, 9 jars.

Next time: a resistant variety like Crimson Crush, wider spacing, strip off low leaves, keep the foliage dry, or grow under cover. Beryl just nodded, she'd warned me.

# Seed order for spring
@ allotment | garden | things to buy for planting in march
Keep it to what we eat. Beetroot Boltardy, carrots (early Nantes, sow thin, fleece against fly), climbing beans Cobra, kale Nero, courgette x1 plant ONLY, we had 60 last summer and colleagues began avoiding me. Squash for storing. Sweet peas as they're pretty.

Already got: peas, rocket, radish, all in date. Share packets with Jonas since 300 cabbage seeds is silly.

Order before Feb, the good ones sell out. Budget £25. First sowing indoors is mid Feb for chillies on the radiator shelf. Nothing outside till the soil is warm.
