persona: cs-undergrad
vocab: os-lab, deadlock, ml, machine-learning, japan-trip, travel, gym, fitness, webdev, react, interviews, leetcode, cooking, flat
topic os-lab: operating systems coursework | everything from the kernel practicals
topic ml-course: notes from the class on training models | stuff about neural nets and overfitting
topic japan-trip: my japan trip | holiday in tokyo and kyoto
topic fitness: working out and getting stronger | exercise plans and injuries
topic web-app: the website we are building as a team | bugs in our group project frontend
topic interview-prep: getting ready for job interviews | coding questions practice
topic cooking: recipes I have tried | cheap meals to make at home
topic flat: problems with the place I rent | living with housemates

# OS lab 3 - deadlock
@ os-lab | os-lab, deadlock | that thing where threads wait on each other
Two threads, two mutexes. T1 grabs A then wants B, T2 grabs B then wants A, and the whole program just hangs. No error, no crash, nothing in the log.

The four conditions from the handout: mutual exclusion, hold and wait, no preemption, circular wait. Kill any one and it can't happen. Easiest fix in practice is always taking the mutexes in the same global order.

TA said to attach gdb and do `thread apply all bt` to see who is blocked on what. Worked first time, felt like magic.

# Round robin vs SJF writeup
@ os-lab | os-lab | comparing two ways of sharing processor time
Ran both schedulers on the same trace of ten processes. SJF wins on average waiting time, as expected, but it needs to know burst lengths in advance which is basically cheating. Round robin with quantum 4 was fairer and nobody starved, but loads more context switches.

Quantum of 1 was terrible, half the time went on switching. Quantum of 50 is just FCFS wearing a hat. Need a graph of turnaround time per quantum for the report, due Friday.

# Page replacement notes
@ os-lab | | which memory block gets thrown out first
Lecture 9, when RAM is full something has to be evicted. FIFO is simple but suffers from Belady's anomaly, i.e. adding more frames can give you MORE faults, which still feels illegal. LRU is good but tracking exact recency is expensive so real kernels approximate it with a reference bit and a clock hand going round.

Optimal = evict the one used furthest in the future. Impossible, only useful as a benchmark. Exam question will deffo be tracing one of these by hand.

# Writing a tiny shell
@ os-lab | os-lab | my own command line with pipes
Lab 2. The loop is read line, split into args, fork, exec in the child, wait in the parent. Took me an hour to realise `cd` has to be builtin because a child changing directory does nothing to the parent.

Pipes: create with pipe(), fork twice, dup2 the ends onto stdin and stdout, and CLOSE the unused ends in every process. I forgot one and `cat | wc` never finished because wc was still waiting for EOF. See also [[OS lab 3 - deadlock]], same flavour of hanging forever.

# Semaphores cheat sheet
@ os-lab | os-lab, deadlock | producer and consumer sharing a buffer safely
wait() decrements and maybe blocks, signal() increments and wakes someone. Binary one is nearly a lock, except anyone can signal it.

Bounded buffer needs three: empty = N, full = 0, mutex = 1. Order matters!! Take empty before mutex. If you do it the other way round the producer sleeps while holding the mutex and nobody can ever consume, so you get stuck like in [[OS lab 3 - deadlock]].

Readers-writers is on the past paper from 2023, go over the version where writers don't starve.

# Lecture 4: gradient descent
@ ml-course | machine-learning | going downhill step by step to fit weights
Idea: compute slope of the loss wrt each weight, take a small step the other way, repeat. Learning rate too big and the loss bounces around or explodes, too small and you wait forever. We plotted 0.1, 0.01 and 0.001 and only the middle one looked sane.

Mini batches = noisy but much quicker per update, and the noise might even help escape bad spots. Momentum is like a heavy ball rolling. Must redo the derivation for logistic regression by hand bc it was in last years midterm.

# Overfitting and regularisation
@ ml-course | ml | memorises training data but fails on new examples
Classic picture: training error keeps dropping, validation error goes down and then back up. That gap is the problem. The degree 15 polynomial went through every single point and was useless everywhere else.

Fixes: more data, simpler model, early stopping, dropout, L2 penalty which shrinks weights. L1 pushes some to exactly zero so you get feature selection for free.

Lecturer's line: if your model is perfect on the training set be suspicious not happy. Linked w/ [[Lecture 4: gradient descent]] for the penalty term in the update.

# Confusion matrix, precision, recall
@ ml-course | ml, machine-learning | why accuracy is misleading for rare cases
If 1% of patients are sick, a model that always says healthy is 99% accurate and completely worthless. So look at the 2x2 table instead.

Precision = of the ones I flagged, how many were right. Recall = of the real ones, how many did I catch. F1 is the harmonic mean. Spam filter wants high precision, cancer screening wants high recall.

I always mix these two up. Trick: pRecision is about pRedictions, REcall is about REality.

# Coursework 2: digit classifier
@ ml-course | machine-learning | recognising handwritten numbers assignment
MNIST, have to beat 97%. Plain logistic regression gives about 92. Two layer net with 128 hidden units got 97.8 after ten epochs on my laptop. The small conv net got 99.1 but the report must justify every choice so maybe keep the simpler one.

Most mistakes are 4 vs 9 and 7 vs 1, honestly some of them I couldn't read either. TODO: plot the worst errors, set the random seed, write the discussion about [[Overfitting and regularisation]].

# k-means tutorial
@ ml-course | | grouping points without any labels
Unsupervised, so no right answers given. Pick k centres at random, assign every point to the closest, move each centre to the mean of its points, repeat until nothing moves. Always converges but maybe to a rubbish solution, so run it several times and keep the best.

Choosing k: the elbow plot, which never has an obvious elbow. Silhouette score is a bit better. Breaks badly on long thin shapes and when the features are on different scales, so standardise first!

# Japan itinerary
@ japan-trip | japan-trip, travel | two weeks abroad day by day plan
Fly in to Haneda on 3 April. Four nights Tokyo (Asakusa hostel), then bullet train to Kyoto for five nights, day trip to Nara for the deer, two nights Osaka, last night back near the airport.

Hana wants to squeeze in Hiroshima, I think it makes it too rushed. Compromise: decide once we are there and the weather is known.

Book before end of Jan: hostel, the ryokan night, Ghibli museum tickets (they sell out in minutes, go on sale on the 10th of the month before).

# Rail pass maths
@ japan-trip | travel | is the unlimited train ticket worth it
The 7 day JR one went up a lot in price, so it's not automatically a good deal any more. Tokyo to Kyoto return is about 28k yen, the pass is 50k. Only pays off if we add Hiroshima, see [[Japan itinerary]].

Without it: buy single shinkansen tickets, and get a Suica card for metro and buses, works in convenience stores too. You can put one on your phone which saves queueing. Decision = no pass unless Hana wins the argument.

# Kyoto temples shortlist
@ japan-trip | japan-trip | shrines to see early before crowds
Fushimi Inari, the one with thousands of orange gates: go at 6am or after dark, it never closes. Kiyomizu-dera for the wooden terrace and the view. Ryoan-ji for the rock garden, sit and stare for a bit. Kinkaku-ji is the gold one, pretty but packed, 30 mins is plenty.

Arashiyama bamboo is nice for photos but tiny. Most places want 400-600 yen cash, so carry coins. Shoes come off a lot, wear decent socks lol.

# Food I want to try in Osaka
@ japan-trip, cooking | | street snacks and noodles to eat abroad
Takoyaki from a stall in Dotonbori (octopus balls, molten inside, will burn my mouth). Okonomiyaki, the cabbage pancake cooked on a hot plate in front of you. Kushikatsu, deep fried skewers, and the rule is NO double dipping the sauce. Proper tonkotsu ramen at 1am.

Also convenience store egg sandwiches, everyone online is obsessed. Priya is veggie and even the soup stock usually has fish in it, so learn the phrase for that and print a little card.

# Things I learned after Tokyo
@ japan-trip | japan-trip, travel | regrets and tips from the holiday
Pack less. Coin lockers at stations are great but the big ones are gone by 9am. Hardly any bins on the street so you carry your rubbish around all day. Cash still matters in small restaurants.

It rained three days out of fourteen, the 500 yen umbrella was the best purchase of the trip. Pocket wifi was pointless, an eSIM would have done it. I'd stay longer in Kyoto and skip the robot cafe. Photos are on the shared drive, need to sort them before mum asks again.

# Beginner strength plan
@ fitness | gym | three day lifting routine for starters
Mon / Wed / Fri, full body. Day A: squat, bench, row. Day B: squat, overhead press, deadlift. 3 sets of 5, and only one heavy set of 5 for deadlift. Add 2.5kg each time I get all the reps, drop 10% if I fail three times.

Start with the empty bar even if it feels silly. Rest 2-3 mins between sets, scrolling doesn't count as a stretch. Current: squat 50, bench 37.5, deadlift 70. Goal by summer is bodyweight on the bar.

# Knee pain after runs
@ fitness | fitness | leg hurts when jogging downhill
Dull ache round the outside of the left one, starts at about 4k, worse going down stairs the day after. Physio at the uni clinic thinks it's IT band / weak hips, not anything torn. Phew.

Told me: cut distance by half for two weeks, side lying leg raises and clamshells every day, foam roll the thigh, replace the shoes (mine have 900km on them, oops). If it's swollen or locking then go back. Ice only if it feels nice, apparently it does not heal anything.

# 10k training log
@ fitness | fitness | preparing for a longer race in spring
Race is 14 May, aim is under 55 mins. Wk 1: 3k, 3k, 5k. Wk 2: 4k, 3k intervals, 6k. Wk 3 was rubbish, had a cold and did one slow jog. Wk 4: 5k in 27:40 which is a pb!!

Most runs should be slow enough to talk. One faster session per week max. Long one on Sunday goes up by a km at a time. Stopped for ten days in March because of [[Knee pain after runs]], so the target may slip a bit.

# Protein on a budget
@ fitness, cooking | gym, cooking | cheap ways to build muscle through diet
Target is around 120g a day which sounds impossible but: 3 eggs 18g, tin of tuna 25g, 200g greek yoghurt 20g, lentils 18g a cup, chicken thigh 25g. Powder works out at about 45p per scoop if you buy the huge bag in the sales.

Don't need to eat it within 30 mins of lifting, that's a myth pretty much. Spread over the day is fine. Peanut butter is mostly fat, sadly, so it does not count as much as I hoped.

# Stretching for desk people
@ fitness | | stiff back and shoulders from sitting
Too many hours bent over the laptop and my neck is wrecked. Routine that takes 8 minutes: cat cow x10, thread the needle each side, hip flexor lunge 45 sec, doorway chest opener, chin tucks against the wall.

Also raise the screen on some books so I look straight ahead, and get up every 40 mins or so. Did it nine days running and the headaches mostly stopped. Skipped a week in exams and they came right back, so there we go, evidence.

# Group project kickoff
@ web-app | webdev | who does what in the team app
Building a booking site for uni sports courts. Me: frontend. Dan: API and database. Aisha: auth and deployment. Leo: design plus testing, in theory.

Must haves: see free slots, book, cancel, email confirmation. Nice to have: waiting list, recurring bookings. NOT doing payments, we all agreed, do not let Dan bring it back.

Standup on Discord Tues and Thurs 6pm. Demo in week 10. Use pull requests, nobody pushes to main, at least one person reviews before merging.

# useEffect infinite loop
@ web-app | react, webdev | component keeps refreshing and hammering the server
Page was firing hundreds of requests a second and Dan's API fell over. Cause: I passed an object literal in the dependency array, it is a brand new object on every render, so the effect runs, sets state, renders again, forever.

Fix: depend on the primitive id instead, or memoise the object. Also return a cleanup function that aborts the fetch so old responses don't overwrite newer ones. The eslint rule did actually warn me about it and I'd switched it off. Lesson learned.

# CORS is ruining my life
@ web-app | webdev | browser refuses to talk to our backend
Frontend on port 5173, API on 8000, so the browser counts it as a different origin and blocks the response. Postman works because it doesn't care. It's not a frontend bug and no amount of fetch options will fix it.

Server has to send Access-Control-Allow-Origin, and for cookies also Allow-Credentials, in which case you can't use the star. Preflight OPTIONS needs a 200 as well. In dev just use the vite proxy and pretend the problem does not exist.

# Booking clash bug
@ web-app | | two people reserved the same court slot
Aisha and I both clicked 6pm at the same moment and both got a confirmation email. The code checks if the slot is free, then inserts, and between those two steps someone else can sneak in. Race condition, same idea as the labs.

Proper fix is a unique constraint on court + start time in the database and catching the error, not more checks in JS. Show "someone just took this" and refresh the list. Dan is adding it, I do the message. Came out of the split in [[Group project kickoff]].

# Deploying the court site
@ web-app | webdev | putting our project online for the demo
Static frontend goes on Netlify, API on Render free tier. The free one sleeps after 15 mins so the first request takes ages, so open it before the presentation starts!!

Env variables must be set in the dashboard, not committed. Aisha found the database password in the git history so we rotated it. Refreshing any page except home gave a 404 until we added a redirect of everything to index.html. Checklist for the demo: wake the server, seed fake bookings, incognito window, phone hotspot as backup.

# Two pointer pattern
@ interview-prep | leetcode | array trick moving inwards from both ends
Works when the list is sorted or you are looking at pairs. Start left at 0 and right at the end, move whichever side makes sense, so O(n) instead of the n squared double loop.

Done: two sum II, container with most water, 3sum (sort first, skip duplicates, that bit always catches me out), valid palindrome. Fast and slow version finds cycles in a linked list.

How to spot it: question says sorted, or asks for a pair/triplet, or wants constant extra space.

# Dynamic programming finally clicked
@ interview-prep | leetcode, interviews | breaking problems into smaller overlapping ones
Stop trying to see the table straight away. Write the plain recursion first, then notice it is solving the same thing repeatedly, then cache it. Only turn it into a loop if asked.

Questions to ask: what is the state, what choices do I have at each step, what's the base case. Climbing stairs, house robber, coin change, longest common subsequence, in that order of pain. Knapsack I can do if nobody is watching. Aim for two a day until the [[Mock interview feedback]] session in Nov.

# Mock interview feedback
@ interview-prep | interviews | what the careers person said I did wrong
Did a practice one with careers and a guy who used to be at Monzo. Good: clear code, tested with an example. Bad: went silent for about four minutes while thinking, jumped into coding before checking the input limits, said "this is probably wrong" three times.

Do next time: repeat the question back, say the brute force out loud first, narrate even when stuck, ask for a hint earlier. They care way more about how you think than finishing. Book another in two weeks.

# STAR stories
@ interview-prep | interviews | examples for tell me about a time questions
Situation, task, action, result. Keep each under two minutes and say I, not we.

Conflict: Dan wanted payments in the project, I showed the timeline, we agreed a cut list. Failure: wiped the test data the night before a demo, then wrote a restore script. Leadership: ran the freshers coding workshop with 40 people. Learning fast: picked up React in two weeks.

Always end with a number or what I'd do differently. Practise out loud, they sound fine in my head and awful in my mouth.

# Grad scheme tracker
@ interview-prep | | deadlines for job applications this autumn
Applied: Bloomberg (online test done), Arm (waiting), Sky (rejected, no feedback, rude). To do: BBC closes 3 Nov, Ocado rolling so go early, Civil Service fast stream has about nine stages, ugh.

CV needs to be one page. Move projects above education, put the court booking link near the top, delete the bit about enjoying films. Cover letter template is in drive but must change the company name, I nearly sent Arm one that said Sky. Follow up after ten working days.

# Dal that actually works
@ cooking | cooking | lentil dinner for almost no money
200g red lentils, rinse til water is clear, simmer with turmeric and a tin of tomatoes for 25 mins. Separately fry onion, garlic, ginger, cumin seeds and chilli in plenty of oil until properly brown, then tip the sizzling lot over the top. That last step is the whole thing, don't skip it.

Salt at the end, squeeze of lemon. Costs about 60p a portion and freezes great. Nani says my onions are always underdone, 15 mins at least. Good with rice or toast tbh.

# Sunday batch cooking
@ cooking | cooking | preparing lunches for the whole week ahead
Two hours and then nothing to think about til Friday. Tray one: chicken thighs w/ paprika. Tray two: whatever veg is dying in the fridge. Big pan of rice, cool it quickly and into the fridge within the hour because rice can make you properly ill.

Boxes: 3 in the fridge, 2 in the freezer. Vary the sauce or you'll hate it by Wednesday: pesto, soy and honey, yoghurt with mint. Roughly £11 for five lunches vs £6 a day on campus. Do the [[Dal that actually works]] on alternate weeks.

# Sourdough attempt no. 3
@ cooking | | bread came out flat and dense again
Looked like a frisbee. Starter was not ready, it should double in 4-6 hours and float in water, mine just sat there sulking. Kitchen is about 17 degrees so everything takes way longer than the recipe says.

Next go: feed it twice the day before, put the bowl in the oven with only the light on, stop adding flour when it's sticky, use wet hands instead. Bake in the casserole with the lid on for 20 mins then off. Tasted nice though, good toasted.

# One pan pasta
@ cooking | cooking | quick meal with barely any washing up
Everything goes in cold: spaghetti, cherry toms halved, sliced garlic, chilli flakes, basil, olive oil, just over a litre of water per 350g. Boil hard and keep stirring for about 9 mins until the liquid turns into a glossy sauce. Salt less than you think, since it all stays in there.

Purists will be angry. Good add ins: spinach at the end, tin of chickpeas, anchovies if Priya isn't eating. Total time 15 mins, one pot, one wooden spoon. Emergency deadline week dinner sorted.

# Knife skills and burns
@ cooking | | how to chop without cutting myself
Cousin who's a chef watched me do an onion and was horrified. Claw grip, fingertips tucked behind the knuckles, blade slides against them. Leave the root on so it holds together. Damp cloth under the board so it doesn't slide about.

A blunt one is more dangerous as you push harder, so get it sharpened, the market guy does it for £4. For burns: 20 mins of cool running water, no butter, no ice, cling film over. Handles of pans turned inwards, learned that the bad way.

# Mould in the bathroom
@ flat | flat | black patches on ceiling and landlord ignoring me
Back again behind the shower and now creeping towards the window. Agency said "open a window", there is a window, it doesn't open, that is the actual issue. Sent photos on 4 Nov and 11 Nov, no reply to the second.

Student union advice: always in writing, give a deadline of 14 days, then go to the council's environmental health. Don't stop paying rent. Meanwhile wipe with the proper spray not bleach, and run the dehumidifier we borrowed from Leo's mum. Keep receipts.

# Bills split spreadsheet
@ flat | flat | how much each housemate owes for electric
Four of us. Energy approx £148/month in winter, wifi £29, water £34, so about £53 each. I pay energy, Priya wifi, Tom water, then settle up on the 1st using Splitwise so nobody is chasing.

Tom was away all of December and wants to pay less. Fair on electric, not on the fixed stuff? We said he skips half the usage part. TV licence: we only stream so not needed, I think, check. Meter reading: send a photo to the chat on the last day.

# House rules we agreed
@ flat | flat | cleaning rota and noise with my housemates
Meeting after the Great Pan Incident. Wash up within 24 hrs, or it goes in a box outside your door. Rota: kitchen, bathroom, bins, week off, rotates every Sunday. Bins are Tuesday night, recycling alternate weeks.

Quiet after 11 on weeknights. Guests fine, more than two nights running then ask. Thermostat 18, between 7-9 and 5-10, jumpers exist. Shared: oil, salt, loo roll, washing liquid, £5 each in the kitty. Everyone actually signed it, Tom drew a duck. Money stuff lives in [[Bills split spreadsheet]].

# Viewing checklist for next year
@ flat | | what to inspect when choosing somewhere to rent
Start looking in January, not November, the panic is made up by agents. At the viewing: run the shower, flush, check signal in each bedroom, look behind furniture for damp, count the plugs, open every window. Ask the current tenants when the agent isn't listening, that's the best info.

Find out: is deposit protected, what's the EPC rating, who fixes stuff and how fast. Walk the route to campus at night too. Not doing a ground floor front bedroom again. Lesson came from [[Mould in the bathroom]].

# Boiler keeps cutting out
@ flat | flat | no hot water and heating shows error code
Shows F1 and goes cold, usually mid shower, obviously. F1 = low pressure. Gauge was at 0.4, should be 1 to 1.5 when cold.

To top up: two little black valves underneath on the silver hose, open both slowly, watch the needle, close both at 1.2, press reset. Tom did it first time and went up to 3, don't do that. If it needs doing more than once a month there's a leak somewhere, so report it. Engineer is booked for Thursday between 8 and 1, someone needs to be in.
