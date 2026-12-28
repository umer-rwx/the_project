persona: cs-undergrad
vocab: concurrency, deadlock, debugging, machine-learning, ml, web-development, react, backend, climbing, rehab, renting, budgeting, personal-finance
topic os-lab: threads and locks in my systems lab | why my concurrent code hangs
topic ml-course: training neural nets for class | machine learning lecture notes
topic web-project: bugs in our group website | building the court booking app
topic algorithms: coding interview algorithm patterns | practising data structures problems
topic climbing: bouldering training and finger care | my indoor climbing sessions
topic student-flat: problems with my rented flat | housemates and household bills

# Too few forks at the round table
@ os-lab | concurrency, deadlock | philosophers waiting forever in a circle
Dining philosophers, five bowls, five single chopsticks. Everyone picks up the left one at the same moment and then waits for the right, which is sitting in the next person's fist. Nothing is broken, nothing crashes; the whole table simply stops. That's the textbook circular wait.

Four conditions have to hold together: mutual exclusion, hold and wait, no preemption, circular wait. Break any one and the freeze cannot happen. The practical fix is boring and reliable: number the sticks and always grab the lower number first. Or put a waiter at the door so only four diners eat at once. I tried the waiter version in the lab and it passed every run. More on stuck buffers in [[Producer stalls on a full buffer]].

# Producer stalls on a full buffer
@ os-lab | concurrency, deadlock | three semaphores kept the queue stuck
The bounded buffer lab had one producer, one consumer and a queue of size four. Three semaphores: `empty` starts at four, `full` starts at zero, and `mutex` starts at one. I wrote the producer as `wait(mutex); wait(empty); ...` and the whole thing locked up the moment the buffer filled.

The bug is ordering. Once the queue is full, the producer sleeps on `empty` while still holding `mutex`, so the consumer can never enter to take something out. Reverse the first two calls: reserve space first, then take the mutex. Consumer is the mirror image. Always print the current semaphore values around a hang like this; it took me twenty minutes to see it by staring at the code.

# Reading a hung process in gdb
@ os-lab | concurrency, deadlock, debugging | attach the debugger and print every stack
When my two-thread demo froze I attached to the running process with `gdb -p` and ran `thread apply all bt`. The backtrace made the problem obvious: thread one was blocked inside `pthread_mutex_lock` on B while holding A, and thread two was doing the exact reverse. Neither had crashed, so the terminal just sat there.

Useful extras: `info threads`, the lock owner column in newer gdb, and `/proc/<pid>/task/*/stack` if gdb is not installed. I added a tiny timeout watchdog in the lab code so a deadlock prints both thread states before aborting. The fix there was lock ordering, same lesson as [[Too few forks at the round table]].

# Condition variables and lost wakeups
@ os-lab | concurrency | thread slept right through the signal
A condition variable is not a signal you can catch later. It has no memory. My worker checked a queue flag, saw it empty, and called `wait`. The main thread pushed a job and called `signal` just before the worker actually went to sleep. The wakeup landed on nobody, and the worker snoozed forever.

Two rules fix almost everything. First, guard the predicate with a mutex and wait in a `while (!ready) condition.wait(lock)` loop, never a single `if`. Second, change the shared predicate before signalling. If several workers could be waiting, use `broadcast` or make the signal specific to one slot. Spurious wakeups are allowed by the standard anyway, so the loop earns its keep.

# A lock-free ring buffer
@ os-lab | | atomic indices avoid taking any mutex
Single-producer, single-consumer queue with a fixed array and two atomic counters. The producer reads `tail`, checks it is not about to wrap into `head`, writes the slot, then publishes the new `tail` with release ordering. The consumer does the mirror with acquire ordering. No mutex, just cache misses and careful memory order.

I kept head and tail on separate cache lines after watching throughput drop when they shared one. A benchmark on my laptop gave about three times the ops of the mutex version for small messages, but that was one producer and one consumer. Multiple producers need compare-and-swap loops and a story for reclaiming memory, which is much harder. Don't reach for this until profiling says locks are the bottleneck.

# Reader-writer locks and starvation
@ os-lab | concurrency | many readers leave the odd job waiting
A reader-writer lock lets any number of readers in together, or one writer alone. Nice when reads dominate. The catch is fairness: if new readers keep arriving, they can walk straight past a writer that is already queued. The writer waits while the read count never reaches zero.

The usual fix is a turnstile queue. Once a writer arrives, later readers wait behind it, so eventually the current readers drain and the writer gets its turn. The cost is more bookkeeping and less read concurrency. On Linux, default pthread rwlocks do not promise writer preference, so check before relying on it. I wrote a test that keeps spawning readers and asserts the writer completes within two seconds.

# Gradient descent by hand
@ ml-course | machine-learning, ml | following the slope downhill step by step
Loss is a bowl and the gradient points uphill. Take the negative slope, scale it by the learning rate, subtract, repeat. We did logistic regression on paper first: derive the partial derivatives, then code one update and compare it with the library. Seeing the same weights after three epochs was strangely satisfying.

Learning rate matters a lot. On the class demo, 0.1 converged smoothly, 0.01 crawled, and 1.0 bounced between opposite walls. Mini-batches trade noisy steps for many more updates per second, and momentum smooths the zigzag. I still get the chain rule wrong on the logistic derivative if I rush, so I write each line out now before touching the keyboard.

# When the model memorises the training set
@ ml-course | machine-learning, ml | validation error climbs after epoch twenty
Plot training and validation loss on the same axes and the problem is obvious. Training loss keeps sliding toward zero while validation loss bottoms out and then climbs back up. The model is memorising quirks instead of learning the pattern. A degree-15 polynomial fitted ten points perfectly and was hopeless between them.

Regularisation is the toolbox: more data, a smaller model, early stopping, dropout, weight decay. L2 shrinks weights smoothly; L1 can push some to exactly zero. My best run stopped at epoch 17 even though training had not finished. The rule from lecture stuck with me: if training accuracy is perfect, be suspicious rather than proud. The step-by-step update lives in [[Gradient descent by hand]].

# Digit classifier coursework log
@ ml-course | machine-learning, ml | handwritten numbers scored below target
MNIST again, target was 97%. Logistic regression reached about 92%. A tiny two-layer network with 128 hidden units got 97.8 after ten epochs, which was enough. A small convolutional model hit 99.1 on my laptop, but the report has to justify every layer and training minute, so I kept the simpler one and explained the trade-off.

The confusion matrix is mostly 4s read as 9s and 7s read as 1s. Some of the training images are barely legible to me too. I fixed the random seed, saved the worst errors as a grid, and compared the epoch curves before writing the discussion. Related to [[When the model memorises the training set]].

# Precision, recall and the useless 99%
@ ml-course | machine-learning, ml | why accuracy lies on rare disease data
If one percent of screenings are positive, a model that always says healthy is 99% accurate and helps nobody. Accuracy hides the interesting class. Write out the two-by-two table and look at precision and recall instead.

Precision asks: of everything we flagged, how much was right? Recall asks: of the real cases, how many did we find? F1 combines them with a harmonic mean. A spam filter can tolerate missed spam, so it wants high precision. Screening wants high recall even if it sends healthy people for extra tests. I still mix the names up, so the mnemonic is: precision is about the predictions, recall is about reality.

# Choosing k without an elbow
@ ml-course | | how many groups should clustering use
K-means is simple: pick k centres, assign every point to the nearest one, move each centre to the average of its points, repeat until the assignments stop changing. It always converges, but it can settle on a poor local answer, so run it several times with different starts and keep the lowest inertia.

Choosing k is the hard part. The elbow plot on our coursework data looked like a smooth ramp with no corner. The silhouette score was more useful, though still only a hint. Standardise features first, because one column measured in pounds can dominate another measured in metres. My elongated two-moon dataset split terribly: k-means assumes round-ish clusters and gets confused when they are long and curved.

# A tiny transformer decoder
@ ml-course | machine-learning, ml | tokens predicting the next word with attention
Decoder-only transformer on a small text corpus. Each token becomes an embedding plus a positional vector, then goes through masked self-attention and a feed-forward block. The causal mask stops position five from cheating by looking at position six. Multiple heads let the model track different relationships at once.

I trained it to predict the next token with cross-entropy loss, then generated text one token at a time and cached the past keys and values. First outputs were nonsense punctuation; after a few hundred steps it copied names and paired brackets. The whole thing is fewer than a hundred lines once attention is written out, but shapes still bite me every time.

# An effect that never stops fetching
@ web-project | react, web-development, debugging | browser hammered the api all evening
The page sent hundreds of requests a second and the API fell over during the demo. The component passed an object literal into the `useEffect` dependency array. On every render that object is a brand-new reference, so the effect runs, sets state, triggers a render, creates another new object, and around it goes.

The fix was to depend on the primitive id, or memoise the object if it truly belongs together. I also returned a cleanup function that aborts the in-flight fetch with `AbortController`, otherwise an old response can overwrite a newer one. The lint rule had literally warned me and I had disabled it with a comment. Now the comment says why the value is stable instead. Similar race behaviour in [[Two clicks, one court booking]].

# CORS blocked the session cookie
@ web-project | backend, web-development, debugging | frontend port could not send credentials
Frontend on 5173 and API on 8000 count as different origins. The browser sent the preflight, got no usable approval, and blocked the response. Postman worked perfectly, which fooled me into thinking the problem was in my fetch call. It was not.

The server has to reply with `Access-Control-Allow-Origin` set to the exact frontend origin and `Access-Control-Allow-Credentials: true`. A wildcard star is forbidden when credentials are included. The preflight `OPTIONS` request also needs to succeed and list the headers you send. Cookies need `SameSite` and usually `Secure`. In development I now use a Vite proxy so the two ports look like one origin. When we deployed, the same variables had to be set again, see [[Deploying to a sleepy free tier]].

# Two clicks, one court booking
@ web-project | backend, web-development, concurrency | both players got a confirmation email
Two people clicked the same court slot within milliseconds and both got confirmations. The handler checked whether the slot was free, then inserted a booking. Between those two statements the other request could also see it free and insert. Classic check-then-act race, straight out of the operating systems lab.

Adding a JavaScript lock in one server process is not enough if you ever run two instances. The real fix is a unique database constraint on court and start time. Insert, catch the duplicate error, and return a clear conflict response so the UI can refresh the slot and offer the next one. I also added an idempotency key for retries. I wrote the error copy and Dan wrote the transaction.

# A booking form nobody can tab through
@ web-project | react, web-development | keyboard users skipped the date picker
The date picker was a `div` with an `onClick`, so keyboard users could not reach it at all. Focus vanished whenever the modal opened. Labels were placeholders that disappeared as soon as you typed, and the error message was only red text with no live announcement.

Winter fixed the markup: real buttons, associated labels, a focus trap that cycles through the dialog, and `aria-live` for submit errors. I tested the whole booking flow with the mouse unplugged and found three more traps. Colour contrast failed on the disabled state too. It added half a day, but the form now works with Tab, Enter and a screen reader. Worth doing before user testing rather than after.

# Deploying to a sleepy free tier
@ web-project | react, web-development, backend | spin up the server before the demo
Static frontend goes on Netlify and the API on a free hosting tier that sleeps after fifteen idle minutes. The first request takes ages while it wakes up, so somebody has to open the site ten minutes before the presentation. We learned that in front of the whole class.

Environment variables live in the dashboard, never in git. Aisha found a database password in the old commit history, so we rotated it and moved the secrets. Refreshing any nested route gave a 404 until we added a rewrite of everything to `index.html`. The demo checklist is now: wake the API, seed a few bookings, load in a private window, and have a phone hotspot ready. The cookie problem came back here until the exact frontend origin was configured.

# Loading skeletons and optimistic updates
@ web-project | | spinner flashed for half a second
A spinner that appears for 150 milliseconds looks like a glitch. We swapped the booking list spinner for grey skeleton rows that match the final layout, so the page stops jumping when data arrives. Screen readers get a polite busy announcement instead of a silent change.

For cancelling a booking I tried optimistic updates: remove the row immediately, call the API, and put it back with an error toast if the request fails. It feels instant, but you have to disable the button while the request is pending and ignore late responses from an older click. We also added a retry button for failed loads. Feels much smoother than blocking the whole page on every request.

# Dynamic programming: memo or table?
@ algorithms | | cache repeated calls in a lookup map
Dynamic programming is just careful caching. Start with a recursive solution, notice the same subproblem appears again and again, and store each answer in a memo keyed by the state. Before recursing, check the cache; after computing, save the result. The base case stops the recursion.

The bottom-up version of dynamic programming fills the same dp array from small subproblems outward, so every recurrence dependency is ready before it is needed. Decide what each array index means, write the recurrence, and set the base row. For coin change or climbing stairs, keep the last two values instead of the whole array. Both memoisation and tabulation solve the same problem; pick recursion when the state graph is sparse, and iteration when you want a flat loop.

# Building a DP table bottom up
@ algorithms | | fill rows from base case outward
The bottom-up version of dynamic programming trades recursion for an array. Decide what each index means, allocate one extra row or column for the empty prefix, and initialise the base cases from the problem statement. Then loop in an order that guarantees every dependency has already been computed. Read the recurrence straight off the memoised version.

For climbing stairs or the minimum number of coins, the transition only looks back one or two cells, so you can keep two variables instead of the whole dp array. That space trick is worth knowing, but write the full array first so you can print it while debugging. When the transition depends on two indices, use a grid and remember the extra border.

# Classic DP problems: coins and robber
@ algorithms | | choose take or skip at every house
Coin change is the classic dynamic programming problem: let `dp[a]` be the minimum number of coins to make amount a, set `dp[0] = 0`, and try every coin that fits: `dp[a] = min(dp[a], dp[a - coin] + 1)`. Iterating amounts left to right allows a coin to be reused. House robber is the other dynamic programming recurrence: at each house choose between skipping it and taking it plus the best answer from two houses back.

The recurrence is usually short. The hard part is writing the state in words and checking the base case. I keep a small dp array of index, meaning and transition beside the code. More on the top-down version in [[Dynamic programming: memo or table?]].

# Graph search: queue or stack?
@ algorithms | | which order explores a maze level by level
A queue gives breadth-first search: explore everything at distance one, then distance two. That is why BFS finds shortest paths in an unweighted graph. A stack gives depth-first search: plunge down one path and backtrack when stuck, which is handy for connected components, cycle checks and topological sorting.

Mark a node visited when you enqueue or push it, not when you pop it, or duplicates explode. Store adjacency lists rather than an n by n matrix unless the graph is dense. Complexity is O(vertices + edges). For grids, BFS layers become your distance table. For recursion, watch the call stack on large inputs. I keep a tiny graph drawn on the corner of the page while coding to trace the frontier.

# Binary search on the answer
@ algorithms | | guess the smallest capacity that works
Instead of searching an array, search the range of possible answers. For shipping packages within days, the answer is between the heaviest item and the total weight. Check whether a proposed capacity works in one greedy pass, then move the upper or lower bound. The predicate has to be monotonic: if capacity x works, anything bigger also works.

Write the loop with explicit half-open bounds and test the empty and single-element cases. Classic traps are integer overflow in the midpoint and off-by-one updates that loop forever. Same pattern solves eating bananas, splitting arrays, and minimising maximum load. The hard part is proving the check function is correct; once it is, the search is mechanical.

# Merge intervals without a whiteboard
@ algorithms | | overlapping meeting times sorted into blocks
Sort intervals by start time first. That single step makes the rest easy. Walk through and keep the current merged block. If the next start is at or before the current end, extend the end to the larger of the two ends. Otherwise push the finished block and start a new one.

Watch the boundary: [1, 3] and [3, 5] touch, and whether they merge depends on the definition in the prompt. I missed that in a practice question and got a wrong answer on one test. The related insert-interval version can be done in one pass without sorting: add everything ending before the new interval, merge overlaps, then append the rest. Sweep-line problems use the same sorted-events idea.

# Bouldering footwork drills
@ climbing | climbing | quiet feet sticky rubber placement
Silent feet is the drill: place each foot on a hold without a sound, and don't readjust once it lands. Do easy problems slowly with three seconds per hand and foot move. It exposes how often I slap the wall in a panic. The aim is to trust the rubber and put the toe where it can push.

Other basics: flag the outside edge to stop swinging, drop the knee on overhangs, and keep hips close to the wall. I spend ten minutes at the start of a session traversing a low wall, then repeat one easy route with perfect placement. When a move feels hard, check the feet before blaming grip. This is the foundation for every harder move.

# A pulley strain and the rehab plan
@ climbing | climbing, rehab | finger popped on a crimp and now stiff
Heard a pop in the ring finger on a small crimp. No bruising, but the side of the joint was tender and swollen for days. The physio thinks an A2 pulley strain: common for climbers who load crimps cold, especially when tired. She said no pulling hard with that hand and no campus board for a good while.

Rehab is boring on purpose. Start with gentle open-hand loading, range of motion, and rice bucket work. Begin with light activity and gradually add load if the swelling stays quiet. Tape a supportive H shape when returning. Finger tendons recover slowly, so the plan is easy routes and footwork for weeks. Meanwhile restart easy rotation work from [[Opposite muscles for overhangs]].

# Opposite muscles for overhangs
@ climbing | climbing, rehab | push work to balance all that pulling
Climbing is almost all pulling. Flexors and lats get strong while chest, triceps, wrist extensors and external rotators stay weak. That imbalance can pull shoulders forward and make elbows cranky. A short push routine twice a week is enough for me.

Push-ups, ring rows, overhead press with light dumbbells, band external rotations, and wrist extensor raises. Keep the reps controlled and stop short of failure. For the shoulders, I do face pulls and scapular retractions before pulling sessions. This is not bodybuilding; it is maintenance. It also helped my finger rehab feel less lonely.

# Rest days are training too
@ climbing | climbing, rehab | sleep and easy walks between sessions
Three hard climbing sessions a week is my limit. Tendons adapt slower than muscles, and the fingers feel fine right up until a snap. On rest days I walk, stretch gently, and sleep a full night. A hard session with bad sleep is a recipe for sloppy feet and bent elbows.

Every fourth week I take a lighter week: half the volume on easy problems. If a joint aches the next morning, that is feedback rather than weakness. I log sessions and note how fingers and shoulders feel. Food with enough protein and water helps recovery more than any supplement I have tried. A short push session is not a substitute for sleep.

# Shoes, brushes and too much tape
@ climbing | climbing | kit bag essentials for a gym session
Shoes need to feel snug without crushing toes. Flat neutral shoes are fine for beginners and slabs; aggressive downturned shoes help steep overhangs but punish tired feet. Resole them before a hole reaches the rand. Brush holds with a soft brush and chalk your hands sparsely; caked chalk is slippery.

My bag has nail clippers, a skin file, finger tape scissors and a small brush. I tape a split fingertip but not every minor flapper, because tape changes how the skin sits. Avoid putting tape over wet skin if possible. Wash hands before taping to help it stick. The kit list is short; most gear upgrades can wait.

# Projecting a boulder problem
@ climbing | | breaking a hard sequence into separate moves
When a boulder feels impossible, it is usually several moves I cannot do yet. I stand back and read the holds, then break the problem into overlapping sections. Work the start, then start plus move two, then the crucial middle link. Find the crux move and ask whether the feet or body position is the real problem.

Watch stronger climbers try it and compare beta, but don't copy blindly; limb length changes the sequence. Take long rests between attempts so the moves stay sharp. If two sessions bring no progress, leave it and come back with fresh skin. The point is to learn a sequence, not to grunt at it until tired.

# Mould, emails and the council
@ student-flat | renting | landlord ignores damp patches in writing
Black mould behind the shower again, and now creeping toward the window. The agency replied "open a window" to photos, but the window does not open, which is the actual issue. I sent written reports with dated photos on 4 November and 11 November. No answer to the second.

The student union advice line said keep everything in writing, give a clear fourteen-day deadline for repairs, and if nothing happens contact the council's environmental health team. Do not stop paying rent. Meanwhile wipe the wall with a proper mould remover rather than bleach, run the borrowed dehumidifier, and keep receipts. It all goes in one folder. This is why the checks in [[Viewing checklist for next year]] matter.

# The shared bills spreadsheet
@ student-flat | renting, budgeting, personal-finance | who owes what for energy and wifi
Four of us in a flat. Winter energy is around 148 pounds a month, wifi 29, water 34, so roughly 53 each before anything else. I pay energy, Priya pays wifi, Tom pays water, and we settle the difference on the first of the month.

Tom was away for all of December and asked to pay less. Fair for the usage part, arguable for the fixed charges, so we agreed he skips half the energy and none of the others. We take a meter photo on the last day and drop it in the group chat. The TV licence is not needed because we only stream. Shared household stuff goes in a separate kitty.

# Seven dinners for thirty pounds
@ student-flat | budgeting, personal-finance | cheap weekly shop with lentils and eggs
Sunday shop: ten eggs, red lentils, rice, frozen mixed vegetables, onions, carrots, oats, a bag of chicken thighs and two tins of tomatoes. Total came to 29.40 pounds. Dinners rotate between lentil dal, traybake veg with chicken, tomato rice with fried eggs, and a big pot of soup. Lunch is leftovers.

The trick is cooking one base and changing the sauce, otherwise by Wednesday everyone hates it. Keep frozen veg for the end of the week when fresh stuff has gone soft. Peanut butter is cheap calories, not a protein miracle. Compare that with six pounds a day on campus and the shared bills spreadsheet looks much friendlier.

# Viewing checklist for next year
@ student-flat | renting | questions to ask before signing a lease
Start looking in January, not at the last minute when every decent place has gone. At a viewing, run the shower and flush the toilet. Check phone signal in every bedroom, look behind furniture for damp, count plug sockets and test every window. Ask the current tenants what the agency is like once the viewing agent is out of earshot.

Also ask whether the deposit goes into a protection scheme, what the energy rating is, who handles repairs and how quickly. Walk the route to campus at night. I will not take a ground-floor front bedroom again after this year. Put the answers in notes next to the photos so comparing flats is less of a blur.

# Boiler error F1 at midnight
@ student-flat | renting | no hot water and pressure below one
The boiler showed F1 and went cold halfway through my shower. The manual says F1 is low pressure. The gauge under the boiler read 0.4 bar; it should be between 1 and 1.5 when cold. Two small black valves underneath feed the filling loop.

Open both slowly, watch the needle, close them at about 1.2, then press reset. Tom overfilled his once to nearly 3 bar, which is bad for the system. If the pressure drops again within a month there is probably a leak, so report it rather than topping it up forever. The engineer is booked for Thursday between eight and one, and somebody has to be home to let them in. Keep the landlord's email handy.

# Housemate agreement on quiet hours
@ student-flat | | meeting after the great pan incident
We held a house meeting after the Great Pan Incident, when one frying pan sat in the sink for four days. New rules: wash up within twenty-four hours or the pan goes in a box outside your door. Cleaning rota rotates every Sunday across kitchen, bathroom and bins. Shared supplies go in a kitty, five pounds each.

Quiet after eleven on weeknights, and guests staying more than two nights in a row need a heads-up. Thermostat stays at eighteen, boost only in morning and evening. Everyone signed the sheet, including Tom's drawing of a duck. It sounds silly, but written expectations make it easier to speak up without a fight.
