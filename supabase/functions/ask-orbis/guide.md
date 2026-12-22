# Covase Tools — the how-to guide the Ask assistant reads

This is what Ask uses to answer "how do I…?" questions. Each topic below describes one screen
(or one part of one): what it is for and the steps for the jobs done on it.

**Keep it true.** When a screen changes, change its topic here in the same piece of work, then run

    python3 tools/build-ask-guide.py

and redeploy the ask-orbis function (index.ts, help.ts, guide.ts). The tool refuses to build if a
bold phrase in the guide is not found in the app's own code.

Format of a topic (the tool parses it):

- Heading: two hashes, the topic id, a bar, the title. Add new topics at the end or beside their neighbours.
- needs: the sidebar item(s) a login must have ticked to be told about it — any one is enough.
  Also: everyone, admin, settings, customise.
- views: the screen ids it describes (so "this screen" finds it).
- about: one sentence — the questions it answers. Ask chooses topics from these lines.
- Body: plain English for office staff. Bold is ONLY for exact on-screen words (buttons, tabs,
  field names, statuses), written as the screen prints them, without the icon. No internals.

## getting-around | Getting around
needs: everyone
views:
about: Signing in and out, passwords, two-step sign-in, how the sidebar and its badges work, using a phone, and why a screen may be missing.

Everything in Covase Tools is reached from the sidebar on the left. The staff sign-in page has an animated night sky behind the box; it is only decoration.

### Sign in, sign out, and passwords
1. Type your **Email** and **Password** and press **Sign in**.
2. Forgotten it? Press **Forgotten your password?**, type your email and press **Email me a link**. The link in the email lasts an hour and lets you choose a new password.
3. To change your password, press **Change password** under your name at the foot of the sidebar, fill in **New password (10+ characters)** and **New password again**, and press **Change password**.
4. To leave, press **Sign out** under your name.

### Two-step sign-in
Only if an admin has switched it on for your login.
1. The first time, after your password, a QR code appears. Scan it with an authenticator app on your phone.
2. Type the 6-digit number the app shows into **Code** and press **Confirm**. From then on you are asked for a code after your password each time.
3. If a code is refused, check the time on your phone and try the next code. For a new or lost phone, ask an admin to press **Reset two-step** in **Users**; you scan a fresh QR code at your next sign-in.

### Use the sidebar
1. Click a section heading to fold that section away, and again to bring it back. **Collapse all** / **Expand all** at the top does every section at once. A folded section still shows the screen you are on and any item with a coral badge.
2. To shrink the sidebar to a strip of icons, click the small arrow button at the top (**Collapse sidebar**) or press the [ key. Hover over an icon for its name and count. Do the same again to widen it. The key is ignored while you are typing or have a window open.
3. Greyed-out items (**Coming soon** when you hover) cannot be opened yet.

### On a phone or tablet
1. The sidebar is hidden. Tap the menu button (**Menu**) at the top left of any screen to slide it in; picking a screen, or tapping outside, closes it.
2. Boards scroll sideways: swipe to move between lanes.
3. Cards cannot be dragged on a touch screen. On the movements, fines, orders and lease fleet boards each card has a **Move** button instead: tap it, then tap the lane, or **Cancel**.
4. On a phone, windows open full-screen.

### Why is a screen missing?
- Your login is not ticked for it. Screens that are not ticked are left out of your sidebar. An admin changes this in **Users**; it applies the next time you open Covase Tools.
- **Users** only shows for admins. **Settings** and **Customise look** at the foot of the sidebar only show if your login has them.
- The section may be folded, or the item may have been hidden for everyone when the sidebar was organised.

### Good to know
- Coral number badges appear only on **WhatsApp** (chats waiting for a reply), **Review queue** (supplier replies waiting to be looked at) and **Fines & penalties** (fines still at new). They vanish at zero and pulse once when the number rises.
- Near the foot of the sidebar, **Live — updates apply instantly** means colleagues' changes and incoming items appear by themselves, with no need to refresh. If it reads **Live updates off**, reload the page.
- Folded sections and the narrow sidebar are remembered on that computer only.

## ask | Ask (this assistant)
needs: everyone
views:
about: How to open Ask, ask by typing or voice, open job references from an answer, rate answers, start a new chat, and set up Siri.

Ask is the assistant built into Covase Tools. It can look things up in the system and explain how to do things, but it cannot change anything: it never edits, sends or deletes.

### Open it and ask
1. Click the **Ask** button at the bottom right of any screen, or press Ctrl and / together (Cmd and / on a Mac). The **Ask ORBIS** panel opens on the right; on a phone it fills the screen.
2. Type your question. On a computer press Enter to send (Shift and Enter for a new line); on a phone tap the arrow button (**Send**). When the chat is empty, example questions are offered as buttons.
3. Follow-up questions carry on from what was said before. Ask knows which screen you are on and which booking, movement, fine, invoice or other record you have open, so "this one" and "how do I use this screen?" work.
4. Close with the cross (**Close**), Esc, or the same shortcut. **New chat** clears the conversation.

### Ask by voice
1. Tap the microphone button (**Speak your question**) and speak.
2. When you stop, the question is sent by itself and the answer is read out loud. Tap the microphone again to stop without sending.
3. The microphone only shows in browsers that support it. If it is missing or blocked, use your keyboard's own dictation.

### Open a job from an answer
1. Job references in an answer are links. Tap a booking (CVB-) or movement (CVM-) reference to open that record.
2. Onboarding (CVN-) and order (CVO-) references open the **Driver onboarding** or **Orders** screen; find the reference there yourself.
3. When an answer names a screen to go to, the name is a link too: tap it to open that screen. It is plain text if your login does not have that screen.

### Who had a car, agreements and changes
- Ask who had a car on a given day, for example "who had AB12 CDE on 3 November?", or which cars a driver has had. A leased car is answered from its **Driver history**, a short-hire car from its bookings. If nothing is recorded for that day, Ask says so and does not guess.
- Ask what a lease car's agreement says: who funds it, the term, the mileage, the rentals and when it ends.
- Ask who changed a lease vehicle, an account, a contact or an order, and when. Changes are kept from 18/12/2026.

### Rate an answer
Under each answer press thumbs-up (**Helpful**) or thumbs-down (**Wrong or unhelpful**); press it again to take it back. After a thumbs-down, say what was wrong in your next message so it can be improved.

### Set up Siri on an iPhone
1. Press **Siri** at the top of the panel. It shows three numbered steps.
2. **Your Siri key**: press **Make a Siri key**, then **Copy**. It is shown once only; keep it private. If the phone goes missing, press **Cancel** beside it.
3. **Make the Shortcut**: in the Shortcuts app, create a shortcut named Ask ORBIS with three actions in order: **Ask for Input**, **Get Contents of URL** and **Speak Text**. The panel gives the address to paste (with a **Copy** button) and exactly what to enter under **Method:**, **Headers:** and **Request Body:**. Make the last action speak **Contents of URL**, then tap **Done**.
4. Say "Hey Siri, Ask ORBIS", then your question. Siri reads the answer back. Follow-ups within 10 minutes remember the last few questions.
5. **Back to the chat** returns to the conversation.

### Good to know
- The conversation is kept on that computer or phone only, and only the most recent messages.
- A booking reference only opens if it is among the latest 500 bookings.
- If Covase Tools has been added to an iPhone's home screen, opening it from that icon goes straight into Ask once you are signed in. Close the panel to reach the rest of the system.
- On a phone the **Ask** button hides while a WhatsApp chat or certain full-screen windows are open.

## command-centre | Command centre
needs: command-centre
views: command-centre
about: What each part of the Command centre start screen shows, how Needs someone is ranked, and where each tile or row takes you.

The **Command centre** is the first screen after signing in: one page of today's picture across bookings, movements, replies, fines, claims and money. Open it any time from **Command centre** in the sidebar. It is read-only; every tile, row and stage is a button that opens the screen or job behind it.

### Read the top of the screen
The dark panel sums up the day in a sentence, with shortcuts **+ New hire**, **+ New movement** and **Open calendar**. The tiles underneath:
- **On hire now**: vehicles out today, a 30-day trend line and the number of clients.
- **Next 7 days**: deliveries, collections and movements from today.
- **Movements**: jobs quoted or booked, and when the next is due.
- **Inbox**: supplier replies to review plus WhatsApp chats waiting.
- **New fines**: fines not yet started, and the number in progress altogether.
- **Open claims**: and how many are flagged.

### See what is coming this week
**The week ahead** has a column for today and the six days after. Click a chip to open that booking or movement, or the day name for everything on that day. A day with nothing says **Clear**.

### Work through Needs someone
The list runs **Urgent**, then **Soon**, then **When you can**, earliest date first within each. It shows eight rows; **Show all** opens the rest. Click a row to open the booking, movement or screen.
- **Urgent**: a booking still Pending or Requested that starts today or tomorrow; a movement only quoted and due by tomorrow; a new driver starting within two days whose onboarding is still open; a Direct Debit collection that did not go through.
- **Soon**: the same bookings and quoted movements two or three days out; a vehicle on hire with no reg, supplier or cost per day on the booking; a movement still Booked after its date; supplier replies to review; WhatsApp chats waiting; new fines; starters within seven days; a new client portal request; Direct Debit invoices not yet added to GoCardless.
- **When you can**: a Booked hire starting by tomorrow with details missing; flagged claims; work ready to bill; overdue invoices; supplier invoices to check.

When nothing is waiting it says **All clear**.

### Use the other panels
- **Just in**: the nine newest arrivals (bookings, movements, supplier replies, fines, claims, supplier invoices, drivers to onboard).
- **Where everything stands**: how many bookings, movements, fines and damage claims sit at each stage. A stage opens that screen without filtering it.
- **Out on hire, by client**: a bar per client in its colour. Click one for the calendar showing only that client. **Colours** changes client colours.
- **Money**: **Hire profit this month**, **Ready to bill**, **Owed by clients**, **Movements in hand** and **Supplier invoices to check**. Each opens its screen.

### Good to know
- Each part only appears if your login can open the area behind it. A login with a limited list of screens needs Command centre ticked by an admin; without it that person starts on bookings, or their first allowed screen.
- It keeps itself up to date. **Refresh** reloads everything; the time of the last update is beside it.
- Outlook calendar entries are not shown here, only on the calendar.

## patch-notes | Updates
needs: everyone
views: patch-notes
about: Where to see what has changed in the system, what the red number beside Updates means, and how to filter, search and mark the updates as read.

**Updates** in the sidebar is the list of what has changed in the system, newest first, written in plain words. Everyone has it. You only see updates about screens your login can open.

### See what is new to you
- A red number beside **Updates** in the sidebar is how many updates you have not read yet. It follows your login, so it is the same on your computer and your phone.
- The dark panel at the top says how many things are new since you last looked and links to the biggest ones. Updates you have not read are marked **New to you**, and a line further down shows where the ones you have already seen begin.
- Leaving the screen counts as having read them. **Mark all as read** does the same without leaving.

### Read an update
Each update is tagged **New**, **Improved** or **Fixed**, and labelled with the screen it is about and the time it went live.
- The dark button on an update opens the screen it is about.
- **Ask how it works** opens Ask and asks the question for you.
- Where an update has a picture, click it (**See it**) to see it full size. Click anywhere to close it.

### Find a particular change
- **Everything**, **New**, **Improved** and **Fixed** above the list show one kind of change.
- **By screen** on the right lists the screens with changes. Click one to see only its updates; click it again to go back.
- The search box looks through the wording of every update.

### Change or delete an update (Simon only)
Only Simon, as global admin, has these buttons; nobody else sees them, other admins included.
- **Edit** on an update opens a window where you can change the kind of change, the heading, the sentence under it and the points (one on each line). **Save update** keeps it, and everyone sees the new wording straight away.
- **Delete** on an update takes it off the list for everyone at once. For ten seconds a bar at the bottom offers **Undo**.
- After that, a deleted update can still be brought back: **Deleted updates** under the list shows what was deleted, when and by whom, with **Restore** beside each one. Only Simon sees that list.

### Good to know
- New ones appear by themselves when something changes; there is nothing to refresh.
- A login that has never opened the screen is shown the last two weeks as new.
- Updates for admins only are marked **Admins**.

## calendar | Calendar
needs: calendar
views: calendar
about: How to read and filter the calendar of deliveries, collections and movements, change a client's colour and show Outlook calendars on it.

One calendar of short-hire deliveries, collections and vehicle movements, coloured by client. Open **Calendar** in the sidebar. Bookings or movements your login cannot open elsewhere are left out.

### What is on it
- A **Delivery** on a booking's start date.
- A **Collection** on the collection date once an off-hire is requested, otherwise the end date. No end date, no collection yet.
- A **Movement** on its movement date.

Cancelled jobs never show. Click any chip, bar or row to open the job.

### Choose a view
Use **Month**, **Timeline** or **Agenda** in the top bar. The choice is remembered on that computer; phones start on **Agenda**. The arrows beside **Today** move a month at a time.
- **Month**: what happens on which day. The strip under each day counts vehicles out on hire, by client. Point at a booking's chip to tint the days it runs across.
- **Timeline**: how long hires run. One bar per hire, grouped by client; a bar fading out to the right has no end date. Movements are markers under each client.
- **Agenda**: a day-by-day list with time, driver, vehicle, client and status.

### Show only some clients or kinds of job
Click a client's pill under the top bar to hide or show that client, and **Deliveries**, **Collections** or **Movements** to hide or show that kind. **Show everything** brings it all back. These choices are not saved.

### See one day and add a job on it
1. In **Month** click the day number; in **Timeline** click the day along the top.
2. The window lists that day's jobs, then everything **Out on hire** by client.
3. **+ New hire from this day** or **+ Movement on this day** opens a new booking or movement with that date filled in.

### Change a client's colour
1. Click **Client colours**.
2. Click the client, then choose **Auto**, one of the ten colours, or any other colour.

It is saved for everyone straight away. Anyone who can open the calendar can do this. The same choice is on a client's account form as **Calendar colour**.

### Show Outlook calendars
The **Outlook** button appears only for the owner of the Outlook mailbox the system is linked to; other staff cannot add their own.
1. Click **Outlook** and switch on the calendars wanted.
2. Under **Client**, pick a client so the entries take its colour and hide or show with it. Or leave **No client — just my diary** and pick a **Colour**.
3. Tick **Share with the team** so everyone who can open the calendar sees them; unticked, only the owner does. Private entries show to others only as a private appointment.
4. Click **Done**.

Beside the client pills, **Outlook as of** and a time says when Outlook was last read; **Refresh** reads it again.

### Good to know
- Dashed means **Not confirmed yet**: a booking still Pending or Requested, a movement only Quoted, or a tentative Outlook entry. Muted means **Completed**: the collection of an off-hired booking, or a movement past Booked.
- Keyboard: the left and right arrows change month and T goes to today, unless a window is open or you are typing.
- Outlook is read-only here: nothing is changed in Outlook, and jobs are not copied into it.

## bookings | Bookings
needs: hires-pipeline
views: hires-pipeline, hires-active, hires-all
about: Adding a short-hire booking, filling in the form, sending it to the supplier, moving it through the stages and finding one on the board.

The Bookings screen is the board of short hires: one card per booking, in columns by stage (**Pending**, **Requested**, **Booked**, **Active**, **Off-hired**, **Paid**). Open it with **Bookings** in the sidebar.

### Add a booking
1. Press **+ New Hire**.
2. Choose the client in **Customer account**, the only box the system insists on. If the client is not listed, click **Dynamics** beside it and search; picking one matches an existing client or offers to create it.
3. Start typing in **Driver** and pick a name from the list, or just type the name. A driver found in Dynamics also fills the delivery address and **Driver mobile**.
4. Under **Delivery**, check the address. To look one up, type the **Postcode**, click **Find addresses** and pick one.
5. Under **Vehicle**, fill in **Registration**, **Make / Model**, **Category** and **Fuel** if you have them; they can be added once the supplier confirms the car.
6. Choose the **Tariff**, **Start date**, **End date (blank = ongoing)** and **Preferred start time**. Type **Cost/day (supplier)**, **Upsell/day (markup)** and, if there is one, **RFT/day (passthrough)**. **Client rate** underneath adds the three together.
7. Choose the **Supplier**. **Booking reference** is for the supplier's reservation number once you have it.
8. Press **Save hire**. The booking is saved as Pending unless you changed **Hire status**, and gets a job number (CVB- and a number), shown in its title when reopened.

### Add extra charges (delivery, collection, fuel, damage)
1. Open the booking and press **+ Add supplementary**.
2. Pick the **Type**, type **Cost £** (the supplier's charge) and **Upsell £** (our margin on top), and set **VAT status** to **Full** or **Outside of scope**.
3. Give it a **Date** unless it is delivery or collection; it is invoiced from that date.
4. Press **Save hire**. A row with no cost and no upsell is not kept.

### Bill one extra charge straight away
1. Open the booking. Under each saved extra charge is a **Bill now** button.
2. Press it. A draft invoice is made for that charge only and opens for you to check and issue. The hire days are not touched and are billed as usual.
3. If the charge was only just added or changed, press **Save hire** first, open the booking again and then press **Bill now**.
4. A charge already on an invoice says so there, with **Open it** to see the invoice.

This works whether the booking is still out, off-hired or already invoiced. A booking set to Not billed by us has no button.

### Send the booking to the supplier
1. Save the booking first: the email is built from the saved details.
2. Open the booking and press **Send to supplier** at the bottom (on a Pending card, the **Send to supplier** button just opens the booking). It only works when **Hire status** is Pending, Requested or Booked and a **Supplier** is chosen.
3. In the **Send booking request** window, add **Notes to supplier (optional)** and reword the **Subject** or email if needed. **Rebuild from template** puts the standard wording back.
4. Press **Send request**.

The email goes from rentals@covase.co.uk with the job number added to the subject, and the booking moves to Requested. If the window says there is no booking email, the supplier needs a supplier account in Accounts with a booking email and a company name containing the name in the **Supplier** list.

### Move a booking on a stage
1. Press the button on the card: **Book** (Requested to Booked), **On hire** (Booked to Active) or **Off-hire** (Active to Off-hired; today becomes the end date if there is none).
2. On an Off-hired card, **Bill** opens **Ready to bill**, where its invoice is prepared.
3. To go backwards or skip a stage, open the booking, change **Hire status** and press **Save hire**.

### Find a booking
1. Type in the search box: client, driver, registration, supplier, make or model, booking reference or job number, in any order.
2. **Client** shows one client; **Sort** can order each column by **Account name (A–Z)**.
3. The Off-hired column shows **Last 30d**; switch to **Last 60d** or **All** at the top of that column.
4. Tick **Show cancelled** to see cancelled bookings in a strip at the bottom. Click a card to open it.

### Good to know
- Automatic moves: Booked becomes Active when the start date arrives; Active becomes Off-hired the day after the end date. With no end date a booking stays on hire.
- A booking whose billing status is Paid sits in the **Paid** column whatever its stage.
- Cards cannot be dragged between columns. The supplier's reply to a request shows up in the **Review queue**.
- The board holds the latest 500 bookings by start date. **Refresh** reloads them.
- **Design cards** changes what cards show for everyone and needs the Customise permission.
- An admin can add to the category, fuel, supplier, start time and extra-charge lists in Settings, under **Dropdown lists**.
- Once a booking has a registration, the car also shows on the **Vehicles** list with a **Short hire** tag, kept up to date from the booking.
- On a phone or tablet, swipe sideways between the columns.

## bookings-changes | Bookings: off-hire, swapping cars, cancelling
needs: hires-pipeline
views: hires-pipeline, hires-active, hires-all
about: Arranging a collection, swapping the car, cancelling, billing status and Not billed by us, emailing or chasing the supplier, and what card badges mean.

Everything here starts on the Bookings board (**Bookings** in the sidebar): click a card to open the booking and use the buttons along the bottom.

### Ask the supplier to collect the car (off-hire)
1. Open a booking that is Booked or Active and press **Offhire** (it is not there at other stages).
2. Leave the box ticked to collect from the delivery address, or untick it and fill in the **Collection address** (**Find addresses** beside **Postcode** looks one up).
3. Set the **Collection date** (needed) and **Collection time**, and add **Notes for the supplier**.
4. Check the **Subject** and **Email body**. Once you have typed in the body, changes to the details above stop flowing in until you press **Rebuild from details above**.
5. Press **Send offhire request**.

The email goes from rentals@covase.co.uk. The booking stays at its stage and its card gains an amber **Offhire** badge with the collection date and time. When that time arrives (the end of the day if none was given), the booking moves to Off-hired by itself, ending on the collection date. To change the details, send the request again.

### End a hire without emailing anyone
1. Press **Off-hire** on an Active card (today becomes the end date if there is none), or open the booking, set **Hire status** to Off-hired, fill in the end date and press **Save hire**.

### Swap the vehicle
A swap is for when the driver changes car part-way through a hire, for example after a breakdown. It can start from the supplier's email or from the booking.

From the supplier's email:
1. In the review queue, an email that names a different car from the one on a booking that is out says **Different car.** and has a **Swap vehicle…** button in place of **Apply to booking**. Press it.
2. The window opens with the new car's registration and details already filled in from the email. Check them against the email, and check the **Changeover date** above all (it starts as the day the email arrived).
3. Add a **Reason for the swap** if you want one kept, and press **Swap vehicle**.

If the email was not a swap after all (the supplier was only correcting the registration), press **Same car, correct the registration** in that window. The booking's car details are overwritten and no new booking is made.

By hand, when you learn about a swap some other way:
1. Open a booking that is Booked or Active and press **Swap vehicle**.
2. Set the **Changeover date** (it can be in the past if you heard late) and, if known, the **New end date (blank = ongoing)**.
3. Type the new car's **Registration** (needed) and other details, and check **Cost/day (supplier)**, which starts at the old car's rate.
4. Press **Swap vehicle**.

Either way the old booking ends on the changeover date and keeps its own car and days, and a new booking starts that day for the new car with the same client, driver, delivery address, supplier reference, category, upsell and RFT. The changeover day is charged once, on the new car. Extra charges are not copied and no email is sent. The old card shows **Replaced** with the new registration; the new one shows **Replaces** with the old. The emails for both bookings show as one conversation. A changeover date in the future leaves the old car out until that day and makes the new booking Booked. A car that has already been swapped cannot be swapped a second time from the same booking: swap from the new one.

### Cancel a booking
1. Press the cross on the card (**Cancel hire**) and confirm, or open the booking and set **Hire status** to Cancelled.
2. The card leaves the board. Tick **Show cancelled** to see it, faded, in the **Cancelled** strip; to bring it back, open it there, change **Hire status** and press **Save hire**.

Cancelling sends nothing to the supplier; tell them from **Correspondence**.

### Billing status and Not billed by us
**Billing status** is **Pending**, **Invoiced in**, **Recharged**, **Paid** or **Not billed by us (billed direct)**. It normally follows the booking's invoices, so leave it alone. The exception: choose **Not billed by us (billed direct)** when the supplier or a third party bills the client direct. That booking stays on the board with a **Not billed by us** badge, has no **Bill** button, is never offered in **Ready to bill**, and counts as nil cost, charge and profit; its rates are reference only. A replacement car booked from it keeps the setting.

### Read the emails, reply or chase the supplier
1. Open the booking and press **Correspondence**. Every email sent and received for it is listed, oldest first; click one to read it and open attachments.
2. Press **New message / chase** to write a fresh email. **To** starts as the supplier's booking email and can be changed (commas between several). Type **Your message** and press **Send reply**. The subject is set for you and carries the job number.
3. Press **Reply to supplier** to answer the supplier's latest email in the same thread. If they have not written yet, this opens a new message instead.

### Good to know
- The left edge of a card shows billing status: grey Pending, teal Invoiced in, purple Recharged, green Paid, dashed grey Not billed by us.
- **Swap vehicle**, **Correspondence**, **Send to supplier** and **Offhire** only appear once a booking has been saved.
- An off-hire request cannot be withdrawn before the collection time. After it, setting the booking back to Active and saving offers to cancel the off-hire and clear the end date.
- Messages cannot be sent to a no-reply address. If there is no booking email on the supplier's account, add one in Accounts.
- A booking cannot be deleted from the board; cancel it instead.

## bookings-dashboard | Bookings dashboard
needs: hires-dashboard
views: hires-dashboard
about: What the Bookings dashboard tiles, charts and lists show, how the filters work, and how to add, edit, move or remove widgets.

The Bookings dashboard shows short-hire figures: headline tiles, then charts and to-do lists (widgets). Open it with **Bookings dashboard** in the sidebar.

### Read the tiles
- **On hire now**: vehicles out today.
- **This week**: bookings starting and ending in the next 7 days.
- **Profit this month**: daily upsell earned so far this month, without extra charges.
- **Average hire length**: hires off-hired in the last 12 months.
- **Ready to bill**: bookings with charges not yet invoiced, and the amount before VAT. Click it to open **Ready to bill**.

### Filter the figures
1. Choose a client in **Client**.
2. Choose a period in **On hire during** (**All time**, **This month**, **Last month**, **Last 3 months**, **Last 12 months**, **This calendar year**). A booking counts if it was on hire at any point in the period, not only if it started then.
3. Tiles and lists follow **Client** only and always describe now; charts follow both.

### Use the lists
Lists such as **Ending in the next 7 days**, **Starting soon, not yet booked** and **Open bookings missing details** show bookings that need a look. Click a row to open the booking.

### Add a widget (needs the Customise permission)
1. For a chart, use the **ADD CHART:** row: pick what to measure, what to group it by, the chart type (**Bars**, **Columns**, **Donut**, **Line** or **Stat tile**) and which bookings to include, then press **Add**.
2. For a list, pick one in the **ADD LIST:** row and press **Add**.

### Edit, move or remove a widget (needs the Customise permission)
1. Click the widget's title or its pencil icon (**Edit chart, axes, key and colours**) to open **Edit widget**.
2. Change the **Title**, **Widget type**, **Measure**, **Group by** and **Which bookings**, or for a list the **List** and **Rows shown**. Further down are item order, axes, key, value labels, colours and size. The preview updates as you go.
3. Press **Save**. **Cancel** leaves the dashboard as it was; **Reset look** clears the appearance settings.
4. On the dashboard, the arrows on a widget move it (**Move earlier**, **Move later**) and the cross removes it (**Remove widget**).
5. **Standard widgets** puts the original set back, after asking.

### Good to know
- The dashboard is shared: a change to the widgets changes it for everyone.
- Without the Customise permission the add rows and the edit, move and remove controls are hidden. An admin switches it on for a login in Users.
- Cancelled bookings are left out of charts unless the widget is set to cancelled bookings.
- Bookings marked Not billed by us count as nil money.
- **Month (days on hire)** spreads a long hire across the months it ran; **Month started** puts everything in the month it began.
- Figures use the latest 500 bookings by start date; the dashboard says so when that limit is reached.

## movements | Movements
needs: movements
views: movements
about: How to add, edit, find and delete a vehicle movement, fill in the form, and move a job through its stages on the board, list or calendar.

The Movements screen holds every job where a transport supplier moves a vehicle from one place to another. Open it with **Movements** in the sidebar; it opens on the board.

### Switch between the board, the list and the calendar
1. Use the buttons at the top: **List**, **Kanban** (the board, one column per stage) and **Calendar**.
2. **List** shows the same cards in one list, with stage buttons (**All**, **Quoted**, **Booked**, **Awaiting invoice**, **Invoiced**, **Paid**) to narrow it down.
3. **Calendar** shows a month with each job on its **Movement date**. **Prev**, **Next** and **Today** change the month. Jobs with no movement date are not shown.
4. Click a card or a calendar entry to open the job.

### Add a movement
1. Click **+ New Movement**.
2. Choose the client in **Customer account** (the only box that must be filled). Add their PO number in **Customer PO / reference** if they gave one: it goes on the invoice as its PO number, so it is only typed once. If it is left blank and a PO is typed on the job's invoice later, the system puts it back on the job.
3. Set the **Movement date** and choose the **Supplier**. **Status** starts at **Quoted** and **Quote date** at today.
4. Start typing a name in **Contact at pickup**. The system searches Dynamics; pick the person and their name, mobile and address are filled in. Or type the name and **Pickup contact phone** by hand.
5. If the address is not filled, type the **Postcode** and click **Find addresses** (or press Enter in the postcode box), then pick from the list. It fills **Address line 1**, **Address line 2**, **Town** and **County**. You can also type the address.
6. Do the same for the dropoff: **Contact at dropoff**, **Dropoff contact phone** and its address boxes.
7. Vehicle and driver are optional. Typing in **Registration** searches Dynamics and fills **Make / Model**; **Driver** searches Dynamics too. Both can be typed by hand.
8. Fill in the mileage and price (see the prices topic), then click **Save movement**.

The job number (CVM- and four digits) is given on the first save and shows in the window title afterwards.

### Change or delete a movement
1. Click the job's card, change what you need and click **Save movement**. **Cancel** closes without saving.
2. To remove a job altogether, open it, click **Delete** and confirm. This cannot be undone. To keep the record, set **Status** to **Cancelled** instead.

### Move a job on a stage
1. On the board, drag the card to another column, or click the small arrow button under the card to move it to the next stage.
2. On a phone or tablet, tap **Move** under the card and pick the stage from the **Move movement to** list.
3. Or open the job, change **Status** and save.

### Find a job
1. Type in the search box at the top. It looks at the client, customer reference, job number, postcodes and towns, registration, supplier, driver and customer-facing notes.
2. With several words, every word must match. Spaces in a registration do not matter.
3. The search works in all three views. **Refresh** reloads the screen.

### Good to know
- Stages run **Quoted**, **Booked**, **Awaiting invoice**, **Invoiced**, **Paid**. In the form's **Status** list, Awaiting invoice is worded **Completed — awaiting invoice**.
- A job at **Awaiting invoice** is picked up on the **Ready to bill** screen. **Invoiced** and **Paid** are then set for you when its invoice is issued and paid.
- An **In progress** column only appears if an older job is still at that stage.
- Cancelled jobs sit in a **Cancelled** strip under the board. Cards cannot be dragged into it (use **Status** in the form) but can be dragged back out.
- The tiles at the top show **Total movements**, **Quoted**, **Active** (booked plus in progress) and **Open quote value**.
- A driver picked from Dynamics is also added to Contacts under that client when you save.
- On a phone the board columns scroll sideways.
- The screen shows the 500 most recently created movements.

## movements-prices-and-emails | Movements: prices, mileage, fuel, supplier emails, journey view
needs: movements
views: movements
about: How a movement's price, mileage, extras and fuel are worked out, how to email the supplier and see the thread, and what the Journey view shows.

All of this is done inside a movement: open the job from **Movements** in the sidebar.

### Work out the mileage
1. Fill in both the pickup and dropoff **Postcode** boxes.
2. Click **Look up mileage**. The system fills **Mileage** and **Drive time (mins)**. You can also type the mileage yourself.

Distance is by road, postcode to postcode, not from the exact address.

### See and change the price
1. The price works itself out from the mileage: £80 for the first 100 miles, then £0.80 for each mile after. This is the **Base charge**.
2. **Markup (£)** is added on top.
3. To use a different price, type it in **Base price override** (before VAT). It replaces the calculated base only; the markup is still added.
4. **VAT %** starts at 20. The box underneath shows the working and the **Quote total inc VAT**.

### Add an extra charge
1. Click **+ Add supplementary** and choose the **Type** (Ferry, Toll, Hotel and so on).
2. Type our cost in **Cost £** and what the client pays in **Charge £**. Always fill in **Charge £**: it is the figure used in the total.
3. Set **VAT status** to **Full**, or **Outside of scope** for no VAT.

### Add the fuel cost
1. Open the job and set **Status** to **Completed — awaiting invoice** (or later). The **Fuel reconciliation** section appears.
2. Type the amount in **Actual fuel cost (£)**.
3. **Fuel markup %** starts at 0, so fuel goes to the client at cost. Type a percentage only if this job should carry a fuel markup.
4. The box shows the **Invoice total inc VAT**. Save the movement.

### Send the request to the supplier
1. Save the movement first, with a **Supplier** chosen.
2. Open it and click **Send to supplier**. The **Send movement request** window shows who it goes to; it is sent from logistics@covase.co.uk.
3. Type anything extra in **Add a note (optional)** first, then check the **Subject** and the email body. Both can be edited. **Rebuild from template** puts the standard wording back.
4. Click **Send request**. The job number is added to the subject.
5. The movement window then shows **Request sent** with the date and time.

### See the emails and chase the supplier
1. Open the job and click **Correspondence**. Every email sent and received for the job is listed, oldest first; click one to read it.
2. **New message / chase** opens a window with **To** (change it, or add addresses separated by commas) and **Your message**. Click **Send reply**.
3. **Reply to supplier** answers the supplier's latest email in the same conversation. If nothing has come in yet it works as a new message.

### Use the Journey view
1. On the board or list, click **Journey** on the job's card.
2. A map draws the route from pickup to dropoff, beside **Road miles**, **Drive time**, the job's total, and the vehicle, driver and supplier where filled in.

### Good to know
- The email uses what is on the form at that moment; sending does not change the stage.
- The send button is greyed out if no supplier is chosen or the supplier's account has no booking email.
- The standard wording is shared. Change it with **Edit template** in the send window, or in Settings under **Email templates**, **Movement request** (needs the Settings permission).
- Keep the job number in the subject: supplier replies are matched to the job by it and appear in the thread and in the **Review queue**.
- The Journey view needs both postcodes on the saved job. On a phone the figures sit under the map.
- Mileage look-up and **Find addresses** need keys that an admin saves in Settings under **Shared service keys**.
- **Design card** (top of the screen, needs the Customise permission) sets which details show on cards and calendar entries for everyone.

## review-queue | Review queue
needs: supplier-replies
views: supplier-replies
about: How to deal with supplier email replies waiting for a person: apply, reply, view the thread, link, dismiss, or chase a supplier.

The system reads replies from suppliers in the rentals@ and logistics@ mailboxes and works out which job each is about. Replies that need a person to check them, and ones it could not match, wait here. Open **Review queue** in the sidebar; the screen is titled **Supplier replies**.

### Read a card
- The heading is the job; an unmatched reply says **Unmatched**, in red, with the sender and subject.
- Top right: what the system thinks the supplier said (confirmed, declined and so on) and how sure it is.
- Below: when it arrived, a summary, details found (reference, reg, vehicle, dates, price) and, in red, any **Question:** the supplier asked.
- Attachments show as chips; pictures open over the page, other files in a new tab.

### Apply a reply
- **Swap vehicle…**: shown in place of Apply when the email names a different car from the one on a booking that is already out. It opens the swap window filled in from the email; see the bookings topic on swapping. If that car is already on the replacement booking the card says so and offers **Mark as dealt with**.
- **Apply to booking**: sets the booking to Booked (a booking that is already Active stays Active) and copies in what the reply gave: supplier reference, reg, vehicle details, start and end dates. If the reply's dates differ from dates already on the booking, a box asks first: OK changes the booking's dates, Cancel keeps them and applies the rest.
- **Apply — collection confirmed**: records the collection date if given. The booking moves to Off-hired by itself when that time arrives.
- **Apply to movement**: moves a Quoted movement to Booked. A quoted price is not copied across. If the reply gives a collection date different from the job's date, a box asks first: OK changes the job's date to the collection date (a different delivery day is written in the job's notes), Cancel keeps the job's date. Either way the reply is applied.
- **Keep Requested · re-source**: leaves a declined booking as Requested so another supplier can be found.

Each takes the card off the queue.

### Reply to the supplier
1. Click **Reply**.
2. Check **To**: the sender, or the supplier account's booking email if the sender was a no-reply address. Change it, or add addresses separated by commas.
3. Type under **Your message** and click **Send reply**.

It goes in the same email conversation, from logistics@covase.co.uk when the card belongs to a movement, otherwise from rentals@covase.co.uk. The card then leaves the queue.

### See the whole conversation
Click **View thread** for every email sent and received for that job. Click a line to open the full message. **Reply to supplier** answers the supplier's latest email. **Open hire** or **Open movement** opens the job.

### Link a reply to the right job
- Unmatched: choose the job in the **— link to hire or movement —** list and click **Link**. The card stays, now matched.
- Matched to the wrong job: click **Re-link**, choose the right one beside **Wrong job? Link to:** and click **Re-link** again.

### Dismiss a reply
**Dismiss** removes the card at once, with no confirmation and no undo. The job is not changed, and a matched reply stays in its thread.

### Chase a supplier who has not replied
1. Open the booking or movement and click **Correspondence**.
2. Click **New message / chase**, check **To**, type the message and click **Send reply**.

It goes to the booking email on the supplier's account; the job number is added to the subject.

### Good to know
- The summary and dates on a card are the system's reading of the email. When a supplier names only a weekday and it is not clear which week is meant, the dates are left empty and the summary says the date needs confirming. Check dates against the email before applying.
- The mailboxes are read automatically during the working day. **Check replies now** reads both at once; the list reloads after a few seconds. **Refresh** only reloads the list.
- The number beside Review queue in the sidebar is how many cards are waiting; it hides at zero.
- The system will not send to a no-reply address. If a supplier has no booking email, add one on its account.
- Messages are plain text: no attachments, and the subject cannot be edited.

## whatsapp | WhatsApp
needs: whatsapp
views: whatsapp
about: How to read and answer WhatsApp chats, archive or delete them, add notes and link a chat to a contact.

Customer WhatsApp conversations, read and answered from inside the system. Open **WhatsApp** in the sidebar.

### Find a chat
1. The search box filters the list by name, number, last message, notes, or linked contact and company.
2. **Chats** shows current conversations; **Archived** shows ones put away.

### Read and reply
1. Click a chat. Our own messages show who sent them (a colleague's name, or **Bot** for automatic ones).
2. Type in the **Type a reply** box and press Enter or the send arrow (**Send on WhatsApp**). Shift+Enter starts a new line.
3. If sending fails, a message says so and your text stays in the box.

### Open photos, voice notes and documents
1. Click a photo to open it full size. Voice notes have a player and **Open**; videos play in place; documents are a link.
2. "not saved here" means the file itself was not kept.

### Archive a chat
1. Open the chat and press **Archive**. It moves to **Archived**; **Undo** shows for 10 seconds.
2. It returns to **Chats** by itself when the customer messages again. To bring it back yourself, open it and press **Unarchive**.

### Delete a message or a chat
1. One message: click the small arrow on it (**Copy or delete**) and choose **Delete message**. **Copy text** is in the same menu.
2. Whole chat: press **Delete**, then **Delete chat** to confirm, or **Cancel**.
3. **Undo** shows for 10 seconds; after that it cannot be brought back from the screen.

### Name, notes and linking a contact
1. Press **Details**, or click the name at the top of the chat.
2. Fill in **Name shown in Covase Tools** (blank uses the contact's or WhatsApp name) and **Notes for the team**, then **Save**.
3. Under **CRM contact**, contacts with the same mobile number are offered, never linked automatically. Press **Link** beside the right one, or search by name, email or mobile.
4. Once linked, **Open contact** opens their record and **Unlink** removes the link.

### Give out our WhatsApp number
1. It is shown as **Our WhatsApp number**, beside the title (above the list on a phone). Click or tap it to copy it.

### Good to know
- The **Reply** pill marks a chat whose last message is the customer's and under 24 hours old. The sidebar badge and the **waiting for a reply** note count those chats; archived ones are not counted.
- WhatsApp only allows a normal reply within 24 hours of the customer's last message. After that a yellow note warns it may be refused; you can still try.
- Replies are text only, and a new chat cannot be started from here.
- Deleting removes it for everyone in Covase Tools; the customer's own WhatsApp is not touched.
- The screen refreshes itself while open; **Refresh** does it at once.
- On a phone the list and chat are separate full-screen panes; the back arrow (**Back to the list**) returns to the list. The chat's header buttons are icons only.

## ready-to-bill | Ready to bill: short hires and movements
needs: hires-recharge
views: hires-recharge
about: How to turn hire days, extra charges and movements into draft invoices, how days are counted, and why a hire or charge is not showing.

**Ready to bill** in the sidebar shows work not yet invoiced and turns it into draft invoices. Its tabs are **Short hires**, **Movements** and **Licence checks** (covered separately). The **Bill** button on an off-hired booking card opens it too.

### Bill short hires
1. On **Short hires**, check the **Bill hire days up to** date. It starts as the last day of last month. It decides the days for clients billed to month end.
2. Each client has a block of hire rows, then **Supplementary charges**. Rows that are ready are already ticked; untick any to leave them for later.
3. Check **From**, **To**, **Days** and **Rate / day**. You can overtype the **To** date (to bill fewer days) and the rate. This changes the draft only, not the booking.
4. Press **Create draft invoice** (or the button offering several). A single draft opens for checking; several are found in Invoices under **Drafts**.
5. Nothing is sent from here. Check the draft, then issue it.

The label beside the client's name says **One invoice for the month** (every ticked row on one draft) or **One invoice per hire**; change it in Billing set-up.

### Which days are offered: month end or the supplier's invoice
A second label beside the client's name says how its hire days are billed. Change it in Billing set-up.
- **Hire days to month end**: days up to the **Bill hire days up to** date, whether or not the supplier has invoiced.
- **Hire days follow the supplier’s invoice**: days up to where the supplier's own invoice for the hire runs. The supplier's invoice must be in Supplier invoices with its hire days line matched to the booking. Under the **To** date the row says **from the supplier’s invoice** and shows that invoice's number, dates and days. The last date on a supplier's invoice is where its block ends and is normally not a charged day, so 27/11 to 25/12 for 28 days is billed to 24/12.
- You can still overtype the **To** date. **Back to the suggested date** undoes it.
- **Bill to month end anyway** on a row uses the **Bill hire days up to** date for that hire instead. **Use the supplier’s dates** goes back.
- A hire whose supplier invoice is not in yet waits behind a link at the bottom that starts **Show** and ends **waiting for the supplier’s invoice**. Shown, it is greyed and cannot be ticked. Add the supplier's invoice, press **Bill to month end anyway**, or type a **To** date.

### Record what was invoiced outside the system
1. Hire days: put the date in the row's **Already invoiced to** box. It saves at once and days up to that date are no longer offered. Clear it to undo.
2. A charge: press **Already invoiced**. It moves under the older or already-invoiced link at the bottom, where **Undo** brings it back.

### How days are counted
- Whole days, **From** to **To** inclusive. The delivery day is always charged.
- A row reaching the end of the hire says **last day of hire**. Whether the collection day counts follows the Collection day rule in Billing set-up. By the clock, a day runs 24 hours from the delivery time: the collection day is charged only when the car goes back more than 29 minutes later in the day than it was delivered. The row shows the times used.
- An amber note means a time is missing on the booking, so the last day has been charged. Check it.
- A replacement car starting the day the old one goes back takes that day's charge.
- The rate is the booking's daily cost, upsell and RFT added together. A row with **no day rate** starts unticked.

### When extra charges are due
- Delivery: with the hire's first invoice.
- Collection, or combined delivery and collection: once the booking is off-hired and its end date is within the up-to date.
- Anything else: as soon as the date on the charge has come, or straight away if it has none. It does not wait for the up-to date, so this month's fuel or damage is offered now.

To bill extra charges on their own, untick the hire rows above them and press **Create draft invoice**. The hire days stay where they are for month end. One charge can also be billed from the booking with **Bill now**.

Charges not due yet sit behind a link at the bottom. Shown, they are marked **Not due yet** and can be ticked to bill now anyway.

### Same car on two bookings
Two rows for one client with the same registration and overlapping days both carry a warning and neither is ticked. Tick only the right one.

### Why isn't this hire or charge showing?
- Only booked, active and off-hired bookings are offered, not pending, requested or cancelled ones.
- Its days are after the **Bill hire days up to** date; this month's days need the date moved later.
- The client follows the supplier's invoice and that invoice is not in yet, or the hire is already billed up to it. Look behind the waiting link at the bottom.
- It is already on an invoice or a draft (look in Invoices). Delete the draft or void the invoice and it comes back.
- **Already invoiced to** covers the days.
- The days are before **Bill short hires from**, or the client's own **Bill from**, in Billing set-up.
- The booking's **Billing status** is **Not billed by us (billed direct)**. Live ones are named in a note at the bottom.
- A charge is not due yet, is marked already invoiced, or is an old charge on a hire that ended long ago (the older link). A new charge on an old hire is shown as normal. One with no amount shows unticked.
- Press **Refresh** to read everything again.

### Bill movements
1. Open **Movements**. It lists jobs at **Awaiting invoice** that are not on an invoice, with job price, extras, fuel and total.
2. Untick any to leave out. Press **Create draft invoice** for one draft per job, or **One invoice for all** to put the ticked jobs together.
3. Issuing the invoice moves the job to Invoiced.

### Good to know
- **still out** means the booking has no end date.
- Fuel showing **none entered** means the draft has no fuel line.
- VAT follows the VAT status on the booking or charge.
- The **Supplier's invoice** column: see Supplier invoices. Clicking the invoice number opens the supplier's invoice over this screen.

### Add the supplier's invoice from here
1. On **Short hires** or **Movements**, drag the supplier's PDF onto the screen, or press **+ Supplier invoice (PDF)**.
2. It is read, matched to its job and opened for checking, exactly as on Supplier invoices.
3. Press the main button at the bottom of that window (for a movement, **Create the client's invoice**). Close the window and you are back on this screen.

### Showing one client only
Arriving here from a supplier's invoice for a hire shows that client only. Press **Show every client** to see everyone again.

## ready-to-bill-licence-checks | Ready to bill: licence checks
needs: hires-recharge
views: hires-recharge
about: How to load Drivetech's licence-check spreadsheet, mark fleet or ad hoc drivers, see which checks are charged, and make the draft invoice.

The **Licence checks** tab of **Ready to bill** sorts Drivetech's licence checks into those recharged to the client and those the management fee covers.

### Add Drivetech's spreadsheet
1. Drop the spreadsheet Drivetech sends with each invoice (the file ending LC.xlsx) on the box at the top, or press **choose files**.
2. In the **Add licence checks** window, check the **Client** for each company; choose it if the system could not match the name.
3. Check **Drivetech invoice number** and, if known, what Drivetech charged per check (never shown to the client).
4. Press the Add button. Checks already on record are skipped.

### Say who is a fleet driver and who is ad hoc
1. People the system cannot place are listed under **Fleet driver or ad hoc?**.
2. Pick **Fleet driver** or **Ad hoc** in each row's dropdown, or use the **Fleet drivers** or **Ad hoc** button beside Mark all.
3. The mark is remembered and can be changed from the same dropdown.

### Which checks are charged
- A nominee's check, or an ad hoc person's: always.
- A fleet driver's own check: covered once a year. Another within the months set in Billing set-up of their last covered check is charged as an additional check.
- Someone not yet marked: nothing, until you say.

Every charged check is the same price, set in Billing set-up.

### Overrule a single check
- **Don't charge**, under **To charge**, leaves that check off.
- **Charge this check** charges one check without marking the person.
- **Charge it**, in the not-charged list (link at the bottom), charges a covered check.
- **Undo** reverses any of these.

### Create the draft invoice
1. Untick any check under **To charge** to leave it for later.
2. Press **Create draft invoice** in the client's block. The draft opens, naming every person, for you to check and issue. Nothing is sent from this tab.

### Good to know
- Checks on a draft or invoice leave the list. Delete the draft or void the invoice and they return.
- Taking a name out of the draft's wording does not free the check. Untick it before making the draft.
- Checks before **Bill licence checks from** are never offered but still count as a driver's last check, so older spreadsheets can be added as history.
- The invoice uses the Licence checks PO kept on the client's account (**Edit fees and POs** on the account form), never a PO kept for another charge.
- A file added by mistake cannot be removed from this screen.

## invoices | Invoices
needs: outgoing, new-invoice
views: outgoing
about: How to find, raise, edit, issue, send, mark paid (by hand or from a bank statement), reopen, void, credit or copy a client invoice, and get its PDF or summary sheet.

**Invoices** in the sidebar lists every invoice and credit note Covase raises. Invoices for hires, movements and licence checks normally start in Ready to bill; anything else is raised here by hand.

### Find an invoice
1. The chips filter the list: **Open** (not paid or void; the starting view), **Drafts**, **Awaiting payment**, **Overdue**, **Paid**, **Void**, **Everything**. The tiles above total drafts, awaiting payment, overdue and **Raised this month**.
2. Search matches number, name, customer, description, PO number or charge type. The charge type shows in small print under the description.
3. Click a row to open it. **Export list** downloads every numbered invoice as a CSV file.

### See which invoices the bank has been paid for
- **Bank statement** at the top of the screen compares money that has come into the bank with the invoices still awaiting payment. Nothing is marked as paid until you press the button.
1. In Lloyds Online for Business, export the account's transactions for the dates you want as a CSV file.
2. Press **Bank statement** and drop the file on the box, or click the box to choose it. The file is read on your computer only and is not kept. Money coming in is listed first. Payments out are only listed, underneath, when they pay a supplier's invoice, and only for people who can open Supplier invoices; that part is explained under Supplier invoices.
3. Each payment in is listed with the invoice or invoices it pays. A payment is ticked only when exactly one answer fits: the bank's wording names the invoice and the amount agrees, or the payer is a client Orbis recognises and the amount fits exactly one invoice or one set of their invoices. One payment can cover several invoices.
4. An amber row is a suggestion to check and is not ticked: the amount is not the invoice's total, or more than one set of invoices fits. Use the box under the row to choose the invoice yourself, or leave it.
5. A row that says no invoice matches is money for something that is not on an invoice in Orbis, such as an invoice raised by hand before Orbis did the billing. A GoCardless payout is left alone, because Direct Debit invoices are marked as paid by GoCardless itself.
6. Untick anything you do not agree with, then press the button at the bottom, which says how many invoices it will mark as paid. Each one is marked as paid on the date the money arrived, with the bank's wording as its note. Jobs on the invoice follow, as when you mark an invoice as paid by hand.
7. Dropping the same file again is safe: payments already used say **Already marked**. **Another file** starts again with a different download.
- Orbis remembers which client a payer's name belongs to once you have confirmed a payment from them, so a bank name that looks nothing like the client is recognised next time.
- To undo one, open the invoice and press **Not paid after all**.

### Several invoices in one PDF
- **Batch PDF** at the top of the screen puts a run of invoice numbers into a single PDF, for printing or sending on in one go. The button only shows for people who have it switched on; an admin ticks **Batch PDF** for a person in Users.
1. Press **Batch PDF**. The note at the top says which numbers the last batch covered, who made it and when. **From invoice number** starts where that batch stopped and **To invoice number** at the newest invoice. Change either number if you need a different run.
2. The list underneath shows what will go in, in number order. Credit notes are included. A void invoice is left out unless you tick **Include void invoices**; an invoice that has been reopened and is back in draft, and a number that was never used, are left out and named.
3. Press **Download PDF** for one file, named like "covase invoices 9181 to 9192", or **Open in a new tab** to look at it or print it straight away (computers only).
4. The system then remembers where the batch stopped, for everyone who has the button, so the next batch starts at the next number. Making an old run again does not move that place back.
- If nothing has been issued since the last batch, the window says so and there is nothing to download.

### Raise an invoice by hand
1. Press **+ New invoice** (top of the screen or in the sidebar), or **+ Invoice this account** on an account's card.
2. Pick the **Account**. Name, address, email, payment method and terms fill in from the account and Billing set-up; overtype anything. For someone not in the system, just type in **Invoice to (name)**.
3. Choose the **Charge type**: what the invoice is for (Management fees, Set-up fee, Finance commission, Licence checks, Short hire, Vehicle movement, Sundry item). The **PO number** box then fills with the PO kept on the account for that charge, if there is one. Type a different PO over it at any time.
4. **Description for the invoice list** shows in the list, not on the invoice.
5. Under **Lines**, type a description and an amount before VAT, and choose **VAT 20%** or **No VAT**. **+ Add line** adds another; the arrows (**Move up**, **Move down**) reorder and the cross (**Remove line**) deletes.
6. The preview on the right redraws as you type (**Open full size** for a new tab). Phones and tablets have no preview; use **Download draft PDF**.
7. **Save draft** keeps it, still without a number.

### How invoice files are named
- Every invoice PDF is named the way Covase always has: the client, then what it is for, then "invoice" and the number, all in lower case apart from registrations. For example "woodland trust hire cars invoice 9169", "andreas stihl andrew acheson hire car invoice 9171", "woodland trust BF23HFH - movement invoice 9172" or "blesma september 2026 management fee invoice 9134".
- A credit note ends "credit note" and its number. A draft ends "draft" until it is issued.
- The summary sheet is named like "woodland trust short hire summary 10 12 2026 9169".
- The middle part comes from the **Charge type** and the jobs on the invoice. For a sundry item or a commission it is the invoice's description, so type that the way you want the file to read.
- The client's part comes from **Name used in file names** on the account form.

### Raise a management fee invoice
1. Start a new invoice, pick the **Account** and choose **Management fees** as the **Charge type**.
2. Three boxes appear. **Month the fee is for** starts at last month. Type the **Number of vehicles**. **Fee per vehicle a month (£)** comes from the account; type it if the account has none yet.
3. The system writes the line (for example "Monthly fleet management fee for November 2026, 173 vehicles @ £15.00 each"), works out the amount, fills in the description for the list and brings in the account's Management fees PO.
4. Anything you type on further rows of that line, such as "per attached summary", is kept when the boxes change.
5. The small print under the boxes says how many vehicles were billed last time, and warns if that month is already on another invoice for the client.
6. If you typed a fee the account does not hold, a link under the boxes keeps it on the account for next time.

### Raise a set-up fee invoice
1. Start a new invoice, pick the **Account** and choose **Set-up fee** as the **Charge type**.
2. Fill in **Vehicle**, **Driver**, **Registration** and **Delivery date**. **Set-up fee (£)** comes from the account, or starts at 250.00 if the account has none.
3. For more than one vehicle on the same invoice, press **+ Add another vehicle** and fill in the next one. Each new vehicle starts with the fee of the one above it, and each fee can be changed on its own. **Remove** beside a vehicle takes it off again.
4. The system writes one line per vehicle, each with its own amount, and brings in the account's Set-up fee PO. With several vehicles the description for the list reads "Set-up fees – 3 vehicles".
5. Anything you type on further rows of a vehicle's line is kept when the boxes change.
6. The small print under the boxes adds up the fees, and warns if a registration is on the invoice twice or already has a set-up fee on another invoice for the client.

### POs on an invoice
- The small print under **PO number** says where the PO came from.
- If you type a PO the account does not hold, the link under the box (Keep as the account's PO for that charge) saves it on the account for that charge type. This is not offered for Short hire, Vehicle movement or Sundry item, which get a PO of their own each time.
- An invoice made in Ready to bill for a single movement takes the job's **Customer PO / reference** as its PO number.

### Issue it
1. Open the draft and press the Issue invoice button, then confirm.
2. The system gives it the next number, dates it today if undated, sets the due date from the terms and locks it.

A draft has no number until then, so an abandoned draft never uses one. It needs a name and at least one line.

### Mark it sent or paid
1. The system does not email invoices. Download the PDF, send it yourself, then press **Mark as sent**.
2. When the money arrives press **Mark as paid**, give the date and an optional note, and confirm.
3. **Not paid after all** puts it back to awaiting payment.

### Put something right after issue
- **Reopen** makes it a draft again, keeping its number. Change it, then press the button starting **Issue again as**. If the client already has it, a credit note is usually better.
- **Void** asks for a reason. The invoice keeps its number in the list but is not owed. A paid invoice has no Void button; press **Not paid after all** first.
- **Credit note** starts one copied from the invoice. Cut it down to what should be credited, keep amounts positive and issue it; its number prints with CR in front.
- **Copy as new** starts a fresh draft with the same details and lines.
- **Delete draft** only appears on a saved draft that has never had a number.

### Get the PDF or the summary sheet
1. **Download PDF** saves it; a draft's PDF is watermarked DRAFT.
2. **Summary sheet**, shown when the invoice has hire-day lines, downloads a spreadsheet of each car, driver, dates, rate, days and charges.

### Good to know
- Once issued, only **Internal notes (never printed)** can still be edited (press **Save notes**), plus the sent and paid marks.
- VAT is worked out once on the whole invoice: 20% of the lines set to VAT.
- **How it is paid** decides what prints: bank details for BACS, or a sentence saying payment will be taken by Direct Debit. For collecting the money, see Direct Debit.
- **Overdue** means unpaid past its due date.
- Deleting a draft or voiding an invoice puts what was on it back in Ready to bill.
- Issuing a movement's invoice moves the job to Invoiced; paying it, to Paid; voiding it, back to Awaiting invoice. A booking's billing status follows its invoices too.

## billing-setup | Billing set-up
needs: outgoing
views: outgoing
about: Where to set the next invoice number, billing start date, day-count rule, licence-check charges and each client's invoice details.

Open **Invoices** in the sidebar and press **Billing set-up** at the top. Change what you need and press **Save**.

### Change the next invoice number
1. Type the new number in **Next invoice number**.
2. Press **Save**.

Only an admin can change it, and it can only go up. Everyone else sees it greyed out.

### Set the short-hire rules
- **Bill short hires from**: hire days before this date are never offered in Ready to bill. A client's own **Bill from** date overrides it.
- **Collection day**: how the last day of a hire is counted. **Always charged (delivery day and collection day both count)**, **Never charged**, or **By the clock (24-hour days from the delivery time)**. By the clock, the collection day is charged only when the car goes back more than 29 minutes later in the day than it was delivered; if a time is missing on the booking the day is charged and flagged.

### Set the licence-check rules
- **Charge per check (£)**: one price for every check recharged to a client.
- **Bill licence checks from**: earlier checks are never offered.
- **A fleet driver's check is extra if within (months)**: how soon after their last covered check another one is charged.

### Set how a client is invoiced
Under **How each client is invoiced** there is a row for every client account:
1. **Invoice to**: the name on the invoice. Leave blank to use the company name.
2. **Invoice address** and **Email**: leave blank to use the ones on the account.
3. **Fees and POs**: shows the monthly management fee and the POs kept for that client. **Edit** opens the same window as **Edit fees and POs** on the account form.
4. **Short hires**: **One invoice per hire** or **One invoice for the month**. Under it, **Days by the supplier's invoice** (hire days are offered up to where the supplier's own invoice runs) or **Days to month end** (up to the end of last month, without waiting for the supplier). Ticking **with summary sheet** adds a reminder beside the client's name in Ready to bill.
5. **Bill from**: that client's own start date for hire days.

### Good to know
- These details fill in new invoices and drafts. Drafts already made keep what they have.
- The payment method and terms shown under each client's name come from the account; change them on the account.
- Only client accounts are listed.
- The **Direct Debit (GoCardless)** block is covered under Direct Debit.
- The **Summary sheet** button appears on any invoice with hire-day lines, whatever the tick says.

## direct-debit | Direct Debit collection (GoCardless)
needs: outgoing
views: outgoing
about: How to link a client's Direct Debit mandate, add an issued invoice to GoCardless, cancel a collection, and what the DD badges mean.

Invoices paid by Direct Debit are collected through GoCardless. Everything is done from **Invoices** in the sidebar.

### Link a client's mandate
1. Press **Billing set-up** and find **Direct Debit (GoCardless)**.
2. The top line says whether GoCardless is connected. **Check connection** tests it again. The buttons below only work once it is.
3. Beside the client press **Link a mandate** (or **Change**).
4. Press **Link** on the right mandate. **Unlink** removes the link.
5. A client is listed here when **Payment method** on its account is **Direct Debit**.

### Add an invoice to GoCardless
1. Issue the Direct Debit invoice. When GoCardless is connected, a question appears straight away asking which day to collect the total.
2. The date starts as the due date, or the earliest day GoCardless can collect if that is later. You can change it, but not to before that earliest day.
3. Press **Add to GoCardless**, or **Not now** to leave it.
4. Later, open the invoice and press **Add to GoCardless** in the strip or at the bottom.
5. If the client has no mandate linked, the question offers **Link a mandate** first.

### Cancel a collection
1. Open the invoice and press **Cancel collection** in the strip.
2. Confirm with **Cancel the collection**, or **Keep it**.
3. Once it has gone to the bank it is too late to cancel.

### Read the strip and the badges
- The strip under the invoice's header says where the collection stands, from not yet added, through collected and paid into the bank, to cancelled or failed. **Check now** asks GoCardless for the latest.
- In the invoice list, **DD** means a Direct Debit invoice. DD with a date means a collection is set up for that day. **DD collected** means GoCardless has taken the money from the client but has not yet paid it into the bank, so the invoice is still awaiting payment. **DD payout** with a date means GoCardless is paying it into the bank on that day. **DD paid** means the money has reached the bank. **DD not set up** means it is issued but nothing will be collected yet.
- The chip **Direct Debit to set up** lists issued invoices with no collection running.

### Deal with a failed collection
1. Open the invoice. The strip gives GoCardless's reason. Press **Try again** and choose a new date.

### Good to know
- Nothing is collected without someone pressing **Add to GoCardless**.
- The amount is always the invoice total and the mandate is always the one linked to the invoice's client.
- Open collections are checked on their own several times a day, and also while someone has the invoice screens open, at most every 15 minutes per computer.
- An invoice counts as paid when the money reaches the bank, not when GoCardless collects it. GoCardless pays out a few days after collecting. When its payout has arrived and the amount equals the invoice total, the invoice is marked **Paid** on its own, dated the day the payout arrived, with the payout's reference in its note. Its movements move to Paid and its bookings follow.
- The payout's reference is the one printed beside the GoCardless payment on the bank statement.
- If the amount collected differs from the total, the invoice is flagged and not marked paid.
- If a collection fails or is charged back after the system marked the invoice paid, the invoice goes back to owed. One marked paid by hand is left alone.
- **Reopen** and **Void** are refused while a collection is set up or with the bank, so the two cannot fall out of step. Cancel the collection first. If the bank already has it, wait for it to finish, then use a credit note.
- Only an issued invoice set to **Direct Debit** under **How it is paid** can be added.
- Failed collections and invoices not yet added also show on the Command centre under **Needs someone**.
- Not possible from here: setting up a new mandate or customer, or adding several invoices in one press.
- Once an invoice has been marked paid it is not checked again, so a later charge-back would not show.

## supplier-invoices | Supplier invoices
needs: received
views: received
about: How to add, check, approve, query and delete a supplier's invoice, prepare the payments to suppliers, see from a bank statement which are paid, and bill or rebill it to a client.

The log of invoices Covase receives from suppliers. Open **Supplier invoices** in the sidebar.

### Find an invoice
1. Use the chips above the list: **To check** (waiting for a person, including queries), **To bill** (checked, but the client has not been billed yet), **Billed** (on a client invoice or a draft), **Our own cost**, **Everything**.
2. Or type in the search box (supplier, their number, description, PO or a matched job number). It searches within the chip you are on.
3. The **Next step** column says where each invoice stands: **Check it**, **Query**, **Bill the client**, **On a draft**, **Billed on** with the client invoice number, or **Our own cost**.

### Add an invoice from a PDF
1. Drag the PDF (or several) onto the screen, or press **+ Add supplier invoice (PDF)** and pick the files. PDFs only, up to 20MB each.
2. The system files the PDF and reads it. The row shows **Reading…**, and a dark note at the bottom of the screen says what is happening until it is done. A file of several pages can take up to a minute.
3. One file opens by itself for checking. With several, open each from the list.
4. If it cannot be read, it is still added. Open it and type the details in.

### A file with several invoices in it
Some suppliers (Fourways, for one) send a single PDF with a separate invoice on every page.
1. Drop the file in as usual. A PDF of more than one page is checked first to see whether it holds more than one invoice.
2. If it does, it is split: each invoice is added to the list on its own, with its own pages as its PDF, and read like any other. The first one opens for checking.
3. A green note at the top of each says which one it is, for example invoice 2 of 4 from that file. **‹ Previous** and **Next ›** step through the others, and **Open the whole file** shows the PDF as it arrived.
4. Check, match and bill each one in the usual way.

An invoice that simply runs over several pages is not split. Neither is one invoice that lists several hires: that stays one invoice to pay, and each of its lines is matched to its own booking (see the matching topic).

### Add an invoice without a PDF
1. Press **Add without a PDF**, fill in the blank invoice (**+ Add line** for each charge) and save.

### Check what was read
1. The form is on the left and the supplier's PDF on the right (**Open full size** opens it in a new tab).
2. Check **Supplier**, **Their invoice no.**, **Invoice date**, **Due**, **Our PO / ref**, **Net**, **VAT**, **Total**, **Terms** and **What it is for**. Pick the **Supplier account (CRM)** if it was not found (see below if the supplier has no account yet).
3. A box headed **From the reader — please check:** lists anything the system was unsure about.
4. Check the **Lines**: description, amount, and **VAT 20%** or **No VAT**. A warning shows if they do not add up to the net.

### Create the supplier's account from the invoice
1. When **Supplier account (CRM)** says **— not linked —**, a line under it either names accounts that could be this supplier (same VAT number or a similar name) or says no account matches.
2. Click a name to link the invoice to that account.
3. If the supplier is new, click **+ Create a new account**. The new account form opens over the invoice, with **Account type** set to **Supplier**.
4. The boxes with a teal edge were filled in from the invoice: company name, address, contact name, email, phone, website, company number, VAT number and payment terms, where the invoice prints them. The supplier's bank details, if printed, go in **Notes**.
5. Check them against the PDF, add anything missing and press **Save account**. The invoice is linked to the new account straight away, and so is any other unlinked invoice with the same supplier name.
6. **Cancel** closes the form and nothing is created.

An invoice added before this was built is read again for the supplier's details when you click the link; that takes a few seconds and changes nothing on the invoice. Bank details copied from an invoice should be confirmed with the supplier by phone before the first payment.

### Do the next step
The coloured **Next step** note at the top of the window says what this invoice is waiting for, and the main button at the bottom does it. Pressing it also approves the invoice if it was still to check.
1. Matched to a movement the client has not been billed for: **Create the client's invoice** makes the draft from what is on the job and opens it. A job at an earlier stage is moved to Awaiting invoice first. If the supplier's figures and the job differ, you are asked before it is made.
2. Matched to a booking, and the lines are extra charges (damage, fuel, a fine and so on) the client has not been billed: **Create the client's invoice** puts the charges on the booking and makes a draft invoice with those charges only, then opens it. The hire days are not touched. It works for a booking that is still out, off-hired or already invoiced. To add a margin first, change the figure in the Client column under **Jobs on the system**.
3. Matched to a booking with hire days, delivery or collection the client has not been billed: the button opens Ready to bill showing that client only, where the hire invoice is made. When the invoice covers bookings for more than one client, every client is shown. If the same invoice also has extra charges, **Bill the extra charges now** sits beside the main button and bills those straight away without waiting for the hire days.
4. A movement is already invoiced but the supplier charged something the client was not billed for: **Bill the extra to the client** opens the rebill box with only those lines ticked and the client chosen.
5. Not matched to any job: choose **Rebill to a client…**, or **Our own cost — nothing to bill** if nobody is to be billed. **It does need billing** in the note undoes that.
6. Already on a draft: **Open the draft invoice**. Already billed: the note names the client invoice and there is nothing to do.
7. **Rebill lines to a client by hand** in the note opens the rebill box whatever the next step is.

### Save, approve or query it
1. **Save** keeps your changes and leaves the status alone.
2. **Save and approve** marks it **Approved** without billing anything yet.
3. **Mark as a query** marks it **Query**. It stays under **To check**.
4. **Read the PDF again** re-reads the stored PDF and replaces what is typed in the window.
5. **Delete** removes it from the log after a confirmation. The PDF is kept. It is not offered once the invoice has been rebilled.

### See which supplier invoices have been paid
- **Bank statement** at the top of the screen compares money that has left the bank with the supplier invoices not yet marked as paid. Nothing is marked until you press the button.
1. In Lloyds Online for Business, export the account's transactions for the dates you want as a CSV file.
2. Press **Bank statement** and drop the file on the box, or click the box to choose it. The file is read on your computer only and is not kept.
3. Under the heading for money out, a payment is listed only when it pays a supplier's invoice on Orbis, or goes to a supplier who has one. Wages and every other payment out are never shown or kept.
4. A payment is ticked only when exactly one answer fits: the bank's wording names the supplier's invoice number and the amount agrees, or the name is a supplier Orbis recognises and the amount fits exactly one invoice or one set of their invoices.
5. An amber row is a suggestion to check and is not ticked. That covers a card payment or Direct Debit under a name Orbis does not know where only one invoice is for exactly that amount, a card payment in another currency, and a payment that names an invoice but for a different amount. Tick it if it is right, or use the box under the row to choose the invoice yourself.
6. A row saying no supplier invoice matches is a payment to a supplier whose invoice is not on Orbis, or one large payment covering invoices Orbis does not have.
7. Press the button at the bottom, which says how many invoices it will mark as paid. In the list the invoice then shows the date it was paid under its total, and opening it shows what left the bank and when.
8. Dropping the same file again is safe: payments already used say **Already marked**.
- Orbis remembers which supplier a name on the statement belongs to once you have confirmed a payment to them, so a card name that looks nothing like the supplier is ticked next time.
- A bank transfer to a name Orbis does not know is never suggested, even when the amount equals an invoice, so a payment to a person cannot appear by accident.
- To undo one, open the supplier invoice and press **Not paid after all**.
- Paying a supplier is still done at the bank. This only records what the bank shows.

### Prepare the payments to suppliers
- **Payments to make** at the top of the screen lists what is owed to suppliers who are paid by bank transfer, one payment per supplier. Orbis only prepares the list: the money moves when you make the payments at the bank.
1. Press **Payments to make**. Each supplier has a box with the invoices still to pay: approved, not yet marked as paid, and in pounds. An invoice that is still to check is shown without a tick box; approve it in the list first.
2. For a supplier whose bank details have been checked, the box shows who to pay, the sort code, the account number, the amount and a reference, each with a **Copy** button for pasting into the bank. The reference is the supplier's invoice number, or the first one and how many more when several invoices are paid together.
3. Untick any invoice you are not paying this time. The amount and reference follow the ticks.
4. A supplier with no bank details, or with details that have not been checked with them, cannot be ticked. An admin adds or checks the details with **Add bank details** or the link in the box (see Accounts).
5. If a supplier is not paid by transfer, choose **Paid by card instead** or **Paid by Direct Debit instead** in their box. They leave the list, and the choice is kept as the payment method on their account.
6. **Download the list** saves the ticked payments as a spreadsheet file to work from.
7. Make the payments at the bank, then press the button at the bottom, which says how many payments it will mark as sent to the bank. Those invoices move to the lower part of the window and are not offered again. **Put back** returns one to the list.
8. An invoice sent to the bank is not yet paid. It shows as paid once a bank statement with the payment on it is dropped on **Bank statement**, which recognises the payment by its reference.
- Left out of the list, and counted in the small print at the bottom: invoices from suppliers paid by card or Direct Debit, invoices not in pounds, and invoices with no supplier account linked.

### Rebill it to a client
1. Open the invoice and press **Rebill to a client…** (offered when the invoice is not matched to a job; otherwise use **Rebill lines to a client by hand**).
2. Choose the **Client**.
3. Type a **Markup**, or leave it empty to charge at cost. Choose **% on each line** or **£ in total, spread across the lines**.
4. Untick any line that should not go on. The table shows **Supplier cost** beside **Client is charged**, and the margin.
5. Press **Create draft invoice**. A draft opens in Invoices. Check the wording, then issue it there.

### Good to know
- A banner saying the invoice looks like a second copy means the same supplier and invoice number are already in the log. It is only a warning.
- Some supplier invoices arrive by email and are read on their own. They appear as **To check** and are checked the same way, but have no **Read the PDF again** button.
- **Billed** is worked out from client invoices, not ticked by hand. Delete or void the client invoice and the supplier invoice returns to **To bill**.
- Supplier invoices can also be added from Ready to bill; they land in this same list.
- Lines matched to a booking or movement start unticked when rebilling, because they reach the client through the job.
- On a phone or small tablet the PDF pane is not shown, only the form.

## supplier-invoice-matching | Supplier invoices: matching to jobs
needs: received
views: received
about: How supplier invoice lines are matched to bookings and movements, how to fix differences on the job, and how to see jobs with no supplier invoice.

A line on a supplier's invoice can be matched to the booking or movement it is for, so the supplier's figures can be checked against the job. Open **Supplier invoices** in the sidebar and click an invoice.

### See the automatic suggestions
1. Open the invoice. The system offers a match under each line it recognises, marked **matched automatically — check**.
2. It goes by the Covase job number, then the supplier's own reference, then the registration and dates, then the driver's name. Lines with nothing of their own follow the invoice's one job.
3. If two jobs could fit, it suggests nothing. Suggestions are only kept when you save.

### One invoice for several hires
Some suppliers (Ogilvie, for one) put a month's hires on a single invoice, a line or two per car.
1. It stays one supplier invoice, because it is paid as one.
2. Each line is matched to its own booking, by the registration and dates printed on that line.
3. **Jobs on the system** shows a card for every booking on the invoice, each checked against its own lines.
4. The **Next step** note lists every booking the client has not been billed for. The main button opens Ready to bill, where each booking's days go on its client's hire invoice.
5. If a line's registration belongs to one booking but the driver named on the line has a different booking, the driver's booking is suggested and the line says it was matched by the driver's name. Check it against the PDF.

### Match a line by hand
1. Under the line press **Match to a job…**.
2. Type a job number, registration, driver or client (same-registration jobs come first) and click the right job.

### Change or remove a match
1. To pick a different job, click the job's name under the line and choose again.
2. To change the part, use the dropdown beside it. A movement line can be **Job price**, **Fuel / charging** or **Extra charge**. A booking line can be **Hire days**, **RFT**, **Delivery**, **Collection** or **Other charge**.
3. To take the match off, press the cross beside it (**This line is not for that job**). After saving, that line is not suggested again.

### Check the job against the invoice
1. Under the lines, **Jobs on the system** shows a card per matched job: the job's figure, the supplier's, and what the client is charged.
2. Each row says **Agrees**, or shows the difference with one button.
3. On a movement, **Use the supplier's figure** sets the job price or fuel cost to the supplier's amount. Where the job has no figure at all (fuel, or an extra), the button adds it. An extra goes on at cost with the supplier's wording, so add any margin on the movement itself.
4. On a booking, the button sets the cost per day or the RFT per day to the supplier's figure, or adds a delivery or collection charge at the supplier's cost. The amount added on for the client is never touched.
5. An extra charge on a booking (a line set to **Other charge**) has no button of its own. Its row has a box in the Client column for what the client is to pay, starting at the supplier's cost. **Create the client's invoice** at the bottom of the window bills it. **Put on the booking, bill later** only adds it to the booking at those figures, and it is then offered in Ready to bill.
6. Each button changes that one thing on the job, and nothing changes without a press.
7. A different number of days from the booking is shown, with no button.
8. A movement at an earlier stage has **Move it to Awaiting invoice**. When everything agrees, press **Create the client's invoice** at the bottom of the window.

### See jobs with no supplier invoice
1. Press the dashed chip **Jobs without a supplier invoice**.
2. Change the date in the box to look further back.
3. **Movements** and **Short hires** are listed with what the supplier has invoiced beside what the client has been billed.
4. The last column says **No supplier invoice yet**, **Agrees**, or that the two sides differ.

### Good to know
- A movement already on a client invoice is never changed from here. Anything the supplier charged on top goes out with **Bill the extra to the client**.
- Changing a booking's rate only affects days not yet invoiced.
- A charge put on a booking from a supplier invoice remembers that invoice. If the same PDF is added a second time, the charge is recognised and is not added again.
- Deleting a supplier invoice that put charges on a booking asks whether to take the unbilled ones off the booking too. Charges already on a client invoice always stay.
- In the list, a matched invoice shows its job numbers, and **Next step** shows the client invoice the job is on once it has been billed.
- A matched invoice stays under **To bill** until its job is on a client invoice or a draft.
- On **Ready to bill**, the **Movements** tab has a **Supplier's invoice** column: the invoice number and amount, whether it agrees, or **not in yet**. On **Short hires**, a row says how far the supplier has invoiced.

## claims | Claims
needs: claims
views: claims
about: How to import the FMG claims spreadsheet, read the claims board and dashboard, open a claim, and fix its account, driver or vehicle link.

The claims screen (**Claims** in the sidebar; the screen is headed **Accident claims**) shows the accident claims FMG is handling. FMG holds the master record: claims come in from FMG's spreadsheet and cannot be added, edited or deleted here. All you change is which client, driver and vehicle a claim is linked to.

### Bring in the latest FMG spreadsheet
1. Press **Import FMG file** and choose the FMG DataSummary spreadsheet.
2. A message confirms how many claims were synced and matched.
3. Press **Match report** to see what could not be linked.

Claims already here are updated by claim reference; new ones are added. Each is linked to a client account (FMG's company, then group), a driver contact (surname plus first name, common nicknames allowed) and a vehicle (a fleet vehicle with that registration, otherwise the latest hire booking with it). Anything still unlinked is looked up in Dynamics; a single clear match is copied into Covase Tools and linked. Accounts and drivers are only linked when exactly one matches.

### Read the board and find a claim
1. Select **Kanban**.
2. Pick the type in the dropdown beside the search box: **Vehicle damage**, **Glass only** or **Reference claims**. The board shows one type at a time.
3. Search by registration, driver, claim reference, client, make or model, insurer reference or repairer.

Vehicle damage lanes are **Reported**, **Booked in**, **Off road**, **Completed** and **Closed**. Glass has **Reported**, **Booked** and **Completed**. Reference claims have **ULR open** and **Closed**. Cards cannot be dragged: the lane comes from FMG's data, so a claim only moves when a newer file is imported.

### Open a claim and fix its links
1. Click the card. The window shows what the claim is linked to, any alerts, and every FMG field under **Incident**, **Vehicle & driver**, **Repair pipeline**, **ULR (uninsured loss recovery)**, **Costs** and **Organisation**.
2. In the **Manual matching** box, type at least two characters under **Account**, **Driver** or **Vehicle (fleet or hire)**. Results come from Covase Tools and Dynamics.
3. Click a result; typing alone is not enough. Choosing a Dynamics result creates that account, contact or vehicle in Covase Tools straight away.
4. Press **Save links**. A box left blank keeps its current link.

Under the links, a line names the **Driver on the day**: whoever had the car on the day of the incident, from the car's driver history or, for a short-hire car, the booking that ran that day. That is not always today's driver. When FMG's driver is the same person the line says **matches FMG**, and if the claim is not linked to that person yet, **Link this driver** links them. It changes the claim's driver link only, never FMG's details. When FMG names somebody else the line turns amber and shows both names, so you can check who was driving; there is no button then, and the driver can still be linked by hand in the **Manual matching** box. If nobody had the car that day, or two entries cover the day, the line says so. For a car the system has no history for there is no line.

### Use the dashboard
Select **Dashboard**. It shows **Escalations** (click a row to open the claim), **Incidents by category**, **Net cost by client**, **Incidents by month** and **Fault split · averages**. It covers every claim type and follows the search box.

### Check the match report
Press **Match report**. It covers the latest import: how many accounts, drivers and vehicles matched, then each missing link with what FMG says and why. **Open claim** takes you to it. It is lost when the page is reloaded; import again to see it.

### Good to know
- Tiles: **Open claims**, **Off road now**, **Alerts** and **Net cost (all)** with the client share.
- Alerts: a damage claim not booked in 7 days after it was reported; a vehicle off road more than 14 days; an estimated completion date that has passed; a third-party-fault claim with ULR still open 45 days after the incident. A grey chip marks claims reported 3 or more days late; it is not counted in **Alerts**.
- A link already on a claim is never removed or replaced by a later import. Imports only fill gaps.
- Each import looks up at most 25 unmatched account names and 25 driver names in Dynamics. The match report says when that limit was reached; import the same file again to carry on.
- The screen shows the 1,000 most recent claims. **Refresh** reloads them.
- On a phone the lanes swipe sideways.

## fines | Fines & penalties
needs: fines
views: fines
about: How fines arrive, the fines board and register, sorting and searching, opening a fine, moving it on, viewing the notice PDF, the PIN and parked statuses.

**Fines & penalties** in the sidebar is the register of motoring fines. The number on the sidebar item counts fines still at **New**.

### How fines arrive
- By email: the system checks the Lex fines mail folder on its own on weekdays, reads each notice, creates the fine at **New** and files the notice PDF with it. **Check mailbox now** runs that check straight away.
- From a COIN file: **Import COIN** adds any offence not already on the register.
- By hand: press **+ New fine**, fill in the form and press **Save fine**.

### Use the board
The screen opens on **Kanban**. Seven lanes run left to right: **New**, **Driver notified**, **Address requested**, **Nominated**, **On COIN**, **To be charged**, **Charged**. Under them sit four parked lanes: **Query (parked)**, **Appeal upheld**, **Refunded**, **Cancelled**.

### Move a fine to another stage
- Drag the card to any lane, including the parked ones.
- Or press the arrow button on the card, which names the next stage.
- On a phone or tablet, press **Move** on the card and pick the lane from the list.
- Or open the fine, change **Status** and press **Save fine**.

Moving a card into **Driver notified**, **Address requested** or **Nominated** stamps today's date the first time. Changing **Status** in the form does not.

### Use the register, sort and search
1. Select **Register** for a plain list.
2. Search by driver, registration, issuer, issuer reference, COIN number or location.
3. Pick one status in the **All statuses** dropdown.
4. Choose the order: **Received — newest first**, **Received — oldest first**, **Offence date — newest**, **Offence date — oldest**, **Amount — high → low**, **Driver A–Z** or **Status (workflow order)**.

Search, status and sort apply to the board as well. The sort choice is remembered on that computer. Received means the day the fine came into the system.

### Open and change a fine
1. Click the card.
2. Change what you need: **Offence type**, **Notice class**, **Issuer**, **Issuer ref**, **PIN**, **Location**, **Registration**, **Driver name**, **Client**, the amounts, **COIN invoice no**, **Charge month (WT sheet)**, **Appeal status**, **Notes**.
3. Press **Save fine**.

**Driver name** suggests contacts as you type; the fine is linked to the contact when the name matches exactly one. Once the registration and the offence date are in, a line under those boxes names the **Driver on the day**: whoever had that car on the day of the offence, from the car's driver history or, for a short-hire car, its booking. That is not always today's driver. **Use this driver** puts the name in the box. If nobody is recorded for that day the line says so, and for a car the system has no history for there is no line. A line under the form shows the dates it was notified, nominated and exported. **Delete** removes the fine for good, after a confirmation.

### View the notice
1. Open the fine and press **View notice** (only there when a notice PDF is stored). The notice opens beside the form.
2. Use the arrows (**Previous page**, **Next page**), minus and plus (**Zoom out**, **Zoom in**) and **Fit**. The mouse wheel zooms; dragging moves the page.
3. The **Open in new tab** icon opens the PDF on its own; **Close viewer** shuts it.

### The PIN
**PIN** holds the code printed on a speeding notice or Notice of Intended Prosecution, used to nominate the driver online. Emailed notices have it filled in when the notice prints one; NONE means the notice was checked and has no code.

### Good to know
- Tiles: **Open fines** (not charged, refunded or cancelled), **Awaiting nomination** (fines at Address requested, plus speeding fines at New or Driver notified), **Total cost (12m)** and **Queries**.
- Park a fine in **Query (parked)** while something is being checked. **Appeal upheld**, **Refunded** and **Cancelled** are end points. Parked cards and **Charged** have no arrow button; drag them or use **Move**.
- A COIN import moves matching fines to **On COIN** by itself.
- "Notice attached" on a card means the PDF is stored.
- **Design card** changes what the cards show for everyone; it needs the Customise permission.
- On a phone the lanes swipe sideways.

## fines-emails-and-reports | Fines: driver emails, COIN import, exports, dashboard
needs: fines
views: fines
about: How to email a driver about a fine, change the email wording, import a COIN file, export the WT sheet, and use the fines dashboard and reports.

Driver emails, the COIN import, the WT sheet export, charts and reports are all on the **Fines & penalties** screen in the sidebar.

### Email the driver about a fine
1. Open the fine. A new fine must be saved first.
2. Press **Notify driver (auto-pay)** for a fine Lex has already paid, or **Request address (speeding)** to ask the driver to confirm their address.
3. Check the preview.
4. Press **Open in mail app**. Your own email program opens a new message, already filled in. Change the wording there if needed and send it yourself.
5. Back in Covase Tools, press **Mark as sent**.

The system does not send the email; your email program does, from your own address. The message is plain text and nothing can be attached; when a notice PDF is stored, a link to it is added at the bottom. If the driver's contact has no email address, the preview warns you; type it in your email program. **Copy text** copies the wording.

**Mark as sent** after the auto-pay email moves the fine to **Driver notified**; after the speeding email, to **Address requested**.

### Get the details for nominating a driver
1. Open the fine and press **Nomination pack**.
2. Use **Copy text**, then nominate on the issuer's portal.
3. Close the window and move the fine to **Nominated** yourself.

Do not press **Mark as sent** in this window: it sets the fine to **Driver notified**, whatever the note on screen says.

### Change the email wording
1. Press **Templates** (also **Fines driver emails** in Settings).
2. Edit the CC list and each email's subject and body. Words in curly brackets, listed at the top, are filled in from the fine.
3. Press **Save templates**. The wording is shared by everyone.

### Import a COIN file
1. Press **Import COIN** and choose Lex's consolidated invoice spreadsheet.
2. Type the COIN invoice date as YYYY-MM-DD, or leave it blank.
3. Type the charge month for the WT sheet (for example Sep 26), or leave it blank.

Only the Motoring Offences lines are read. An offence already on the register gets its COIN number and date, has empty details filled in, and moves to **On COIN** if it had not got that far. Anything else is added as a new fine at **On COIN**.

### Export the WT sheet
Press **WT sheet export**. A spreadsheet downloads listing every fine at **On COIN**, **To be charged** or **Query (parked)** that has a COIN number, grouped by COIN. Each fine is stamped as exported, but its status does not change, and it is exported again next time while it stays in those statuses. Paste the download into the WT sheet yourself.

### Use the dashboard
Select **Dashboard** for the charts. It follows the search box and status dropdown and leaves out cancelled fines. With the Customise permission you also see **ADD WIDGET:** – pick a measure, a grouping and a chart type, then press **Add**; the cross on a chart (**Remove widget**) takes it off, for everyone. A chart cannot be edited or reordered.

### Build a report
1. Select **Reports**.
2. Set the filters (**Offence from**, **Type**, **Status**, **Driver contains**), then **Group by**, **Sort by** and **Direction**, and tick the columns. The table updates as you go.
3. Press **XLSX** to download it, or **PDF** for a print page you can save as a PDF.
4. To keep the set-up, type a **Report name** and press **Save report**. Pick it later from the saved reports dropdown; **Delete** removes the one picked.

### Good to know
- Reports and the WT export ignore the search box and status dropdown. Reports never include cancelled fines.
- Saved reports are shared; saving under an existing name replaces it.

## accounts | Accounts
needs: accounts
views: accounts
about: How to add, change, find or remove a client, supplier, funder or dealer account, keep a supplier's bank details, and what each button on an account card does.

Accounts holds every company Covase deals with: clients, funders, suppliers and dealers. Open **Accounts** in the sidebar.

### Find an account
1. Type in the **Search accounts…** box. It looks at the company name, contact name, email, phone, account manager and MHA reference; the words can be in any order.
2. Narrow the list with **All**, **Clients**, **Funders**, **Suppliers** or **Dealers**.
3. Click a row to open it out and see the details and buttons.

### Add an account
1. Click **+ New Account**.
2. Type the **Company name** (the only box that must be filled in) and choose the **Account type**: Client, Funder, Supplier or Dealer.
3. Fill in what you know: **Status**, **MHA reference**, the main contact's **Contact name**, **Email** and **Phone**, the **Account manager**, **Website**, **Company number**, **VAT number** and notes.
4. For the address, type the postcode and click **Find addresses**, then pick the address from the list; or type the lines in yourself.
5. Under **Billing preferences** choose the **Payment method** (BACS or Direct Debit) and **Payment terms**. A new invoice for the account starts with these.
6. Click **Save account**.

A new account starts as a Client, Active, BACS, 28 days.

### Keep a client's fees and POs
1. Open the client's account form (**Edit**). Under **Fees and purchase orders** press **Edit fees and POs**. A new account has to be saved first.
2. Type the **Monthly management fee (£ per vehicle)** and, if wanted, the **Set-up fee (£ per vehicle)**.
3. Under **Purchase orders**, press **+ Add a PO**, choose the charge type it is for, type the PO number and, if useful, a note such as the year it covers. One PO per charge type. **Any other charge** is used when a charge type has no PO of its own.
4. Press **Save fees and POs**. New invoices for that client bring in the fee and the PO for their charge type.
5. When the client issues a new PO, change the number here.

### Keep a supplier's bank details
1. Open the account's form (**Edit**). Every account that is not a client has a line headed **Bank details for paying them**, showing the name on the bank account, the sort code, the account number and whether they have been checked with the supplier. A new account has to be saved first.
2. Only an admin can add or change them: press **Add bank details** or **Edit bank details**. Everyone else can read them.
3. Type the name on their bank account, the sort code and the account number. If one of the supplier's invoices prints bank details, the window shows them with **Use these** to fill the boxes.
4. Fill in the reference box only if the supplier wants one fixed reference on every payment. Left empty, each payment quotes their invoice number.
5. Tick the box saying you have checked the details with the supplier, by phone on a number Covase already had, then press **Save bank details**. Payments can only be prepared for a supplier once this is ticked.
6. If the name, sort code or account number is changed later, the tick comes off and has to be ticked again after checking the new details. Every change is logged with who made it.
- The payment method on a supplier's account says how Covase pays them: BACS for a bank transfer, Direct Debit, or Card. Only suppliers paid by bank transfer appear in Payments to make.

### Set how a client is written in file names
1. Open the client's account form (**Edit**). A new account has to be saved first.
2. In **Name used in file names**, type how the client should appear at the start of every file the system makes, for example "woodland trust". It is kept as soon as you click away, always in lower case.
3. Leave it empty to use the company name without "The" at the front or "Ltd" / "Limited" at the end.

### Use the buttons on an open account
- **Overview** opens the client overview window: everything held for that company in one place.
- **Edit** opens the account form; make the change and click **Save account**.
- **Other addresses** keeps extra addresses for the company. Choose the **Kind** (**Registration (prints on POs)**, **Invoice (prints on POs)**, **Delivery site** or Other), add a **Label** and **Reference** if wanted, type the address and click **Add address**. It needs at least the first line or the postcode. The cross beside an address removes it; purchase orders already raised keep their printed copy.
- **Documents** opens the files kept against the account.
- **Changes** shows who changed the account's details and when, with the old value and the new one.
- **+ Invoice this account** starts a new draft invoice with this account already filled in.
- The cross at the end removes the account. It asks first, and it cannot be undone.

### Good to know
- Some boxes only show for certain account types. **Calendar colour** is for clients only: **Auto** lets the system pick, or choose a swatch or any other colour; it is how the client shows on the calendar and command centre. **Booking request email** is for suppliers only: it is where booking requests to that supplier are sent, and a request cannot be sent without it. **How they take vehicle orders** is for dealers, funders and suppliers.
- If **Dynamics ID** is filled in, an **Open in Dynamics** link appears on the card and the form.
- There is no import button on this screen. A client can be brought in from Dynamics on the booking form instead: use the **Dynamics** link beside **Customer account**; picking a company that is not here yet asks whether to create it.
- **Old address** only shows on accounts whose address was typed before addresses were split into separate boxes. It is kept for reference and cannot be edited.
- Admins can add their own choices to the Account manager and Payment terms lists, and to the invoice Charge types, in Settings, under **Dropdown lists**.

## contacts | Contacts
needs: contacts
views: contacts
about: How to add, change, find or remove a driver or other person, link them to a company, and how contacts arrive from Dynamics.

Contacts holds the people: drivers, fleet managers and anyone else at a client or supplier. Open **Contacts** in the sidebar.

### Find a contact
1. Type in the **Search contacts…** box. It looks at first name, surname, preferred name, email, mobile, employee number, job description and the company's name; the words can be in any order.
2. Narrow the list with **All**, **Drivers**, **Fleet Mgrs** or **Leavers**.
3. Click a row to open it out.

### Add a contact
1. Click **+ New Contact**.
2. Type the **First name** and **Surname** (both are needed). Add a **Preferred name** if the person goes by something else; the list then shows that name instead.
3. Choose the company in **Account**, and add the **Employee number** if there is one.
4. Fill in **Email**, **Mobile** and the address. **Find addresses** beside the postcode fills the address in from a postcode. **Address type** says whether it is Home, Work, Correspondence or Other.
5. Set the **Contact type** (Driver, Fleet Manager, Finance, Director or Other) and **Employee status** (Employed, Leaver, Contractor or Unknown), and add **Job description** and **Driver grade** if known.
6. Click **Save contact**.

A new contact starts as a Driver, Employed, with a Home address.

### Change a contact, or link them to a company
1. Open the contact's row and click **Edit**.
2. Make the change. To link or move the person, pick the company in **Account**; it must already be in Accounts.
3. Click **Save contact**.

### Mark someone as a leaver
1. Open the contact and click **Edit**.
2. Change **Employee status** to Leaver and click **Save contact**.

They stay on the list and appear under **Leavers**.

### Remove a contact
Open the row and click the cross at the end. It asks first, and it cannot be undone. For someone who has left, marking them as a leaver keeps their history.

### Good to know
- **Documents** on an open contact holds files such as a driving licence.
- **Changes** on an open contact shows who changed the person's details and when, with the old value and the new one.
- **Cars they have had** on an open contact lists every car the person has had, leased and short hire together, with the dates.
- There is no import button on this screen. Contacts come in from Dynamics as you work: on a booking, typing in the **Driver** box searches Dynamics, and picking a person who is not here yet adds them to Contacts as an employed driver for that client. The same happens when a Dynamics driver is picked on a movement or a driver onboarding case.
- If **Dynamics contact ID** is filled in, an **Open in Dynamics** link appears beside it on the form.
- **Old address** only shows where an address was typed before addresses were split into separate boxes; it cannot be edited.
- The driver list on the vehicle form comes from Contacts, so add the person here first.
- Admins can add their own choices to the Contact type, Employee status and Address type lists in Settings, under **Dropdown lists**.

## vehicles | Vehicles
needs: vehicles
views: vehicles
about: How to find, add, change or remove a vehicle, how cars on short hire show in the list, what the boxes on the vehicle form mean, and how to open the full vehicle record.

Vehicles is the list of every vehicle Covase looks after: the lease vehicles, with their contract and money details, and the cars out on short hire, which are part of the fleet too. Open **Vehicles** in the sidebar.

### Find a vehicle
1. Type in the **Search reg, client, driver, make…** box. It looks at the registration, make, model, derivative, the vehicle's name, the client and the driver; a registration works with or without the space. A car on short hire is also found by its supplier and by the job number of any booking it has been out on.
2. The list opens on **Live**: every vehicle that is active or on order. **Active** and **Ordered** show one or the other, **Gone back** shows vehicles that have been returned, and **All** shows everything.
3. Once a car on short hire is on the list a second set of choices appears beside the first: **All kinds**, **Leased** and **Short hire**.
4. The list runs in client order, then by registration. Click a row to open it out. A lease vehicle's row shows the registration, the car, **Account**, **Driver**, **Funder**, **Renewal** date and status.

### Cars on short hire
A car on a short-hire booking gets a row of its own as soon as the booking has a registration, with a **Short hire** tag beside the registration. The row is made and kept up to date from the car's bookings, so nothing is typed twice: change the booking and the row follows.
1. The row shows **Account**, **Driver**, **Supplier** and when the car is **Due back**, or **No end date yet**. A car that is booked but not out yet shows the day it **Starts**; one that has gone back shows the day it was **Off-hired**. The status reads **On hire**, **Booked** or **Off-hired**.
2. Open the row to see every booking the car has been out on. A car hired more than once is still one row.
3. Click a booking in that list, or press **Open the booking**, to go straight to it. This needs Bookings switched on for your login.
4. **Open record** opens the car's record, with its bookings and any fines, claims and movements against the registration.

A car on short hire has no **Edit** button and cannot be removed here, because it follows its booking. When it goes back it leaves **Live** and is kept under **Gone back**. A booking with no registration yet, or with TBC typed in, has no row until the registration is entered. Cars on short hire are not shown on the Lease fleet board or in the CRM dashboard, and in a client's overview they are listed with the client's short hires.

### Who had a car on a given day
Press **Who had it?** at the top of the screen. One window answers it for any car, leased or on short hire.
1. **A car on a date**: type the **Registration**, pick the day and press **Find**. The answer names the driver and the client and says whether the car was leased or on short hire, with the job number and supplier for a hire. Every stretch recorded for the car is listed underneath with that day's one marked; pick another day and the answer changes without searching again. Click a row to open the vehicle's record, or the booking for a short hire.
2. **A driver’s cars**: start typing a name and pick the person. Every car they have had is listed, leased and short hire together.
3. **Reports**: **Who drove what** downloads everyone who had a car between two dates, for one client or all of them, with the days that fall inside the period. **P11D** downloads each driver and leased car for a tax year.

A leased car is answered from the **Driver history** on its record, a short-hire car from its bookings. If nothing is recorded for the day, it says so.

### Add a vehicle
1. Click **+ New Vehicle**. The form has five tabs; nothing is compulsory, so fill in what you have.
2. **Overview**: **Registration**, a **Name / label**, the **Client account**, **Driver**, **Funder** and **Supplying dealer**, the reference numbers, **Source** and **Status** (Active, Ordered, De-hired or Cancelled).
3. **Spec**: **Manufacturer**, **Model**, **Derivative**, **Engine size**, **Fuel type**, **Transmission**, colour, **VIN (chassis number)** (17 letters and numbers, saved in capitals with no spaces; a note appears if it does not look like a VIN, and it is still saved), **P11D value (£)**, emissions and options.
4. **Contract**: **Term (months)**, **Annual mileage**, **Payment profile**, **Funding method**, **Contract type**, **Finance rental (£/mo)**, **Service rental (£/mo)** and **Excess mileage (ppm)**.
5. **Financials**: **Commissions (£)**, **Set up fee (£)**, **Management fee (£/mo)**, **Other revenue (£)** and **Costs (£)**. **Calculated total profit** updates as you type.
6. **Dates**: order, delivery and contract dates, **Renewal date**, **De-hire date** and MOT dates.
7. Click **Save vehicle**.

### Change a vehicle
1. Open the vehicle's row and click **Edit**.
2. Go to the tab you need, make the change and click **Save vehicle**.

### Open the full record
Open the vehicle's row and click **Open record**. This leads to the full vehicle record used for lease vehicles, with its stages, driver history and mileage. **Edit all fields** on that record brings you back to this form.

### Remove a vehicle
Open the row and click the cross at the end. It asks first, and it cannot be undone.

### Good to know
- **Documents** on an open vehicle holds its files.
- **Changes** on an open lease vehicle shows who changed its details and when, with the old value and the new one. Short-hire cars do not have it.
- The opened-out card has three blocks: **Vehicle**, **Contract** and **Deal economics**. **Total rental** is the finance rental plus the service rental. **Total profit** is commissions + set up fee + (management fee × term) + other revenue − costs.
- The **Renewal** date on a row turns orange when it is within the next 90 days.
- The tiles at the top show **Active fleet**, **Renewals ≤90 days**, **Contract hire** and **Electric / PHEV**. **Active fleet** counts lease vehicles and cars out on short hire together, and says how many of each underneath.
- When **Fuel type** is Electric, the **Engine size** box is labelled **Battery size**.
- Cancelled vehicles have no filter of their own; they show under **Gone back** and **All**.
- The **Client account**, **Funder** and **Supplying dealer** lists come from Accounts and the **Driver** list from Contacts, so add those first.
- Admins can add their own choices to several of the form's lists in Settings, under **Dropdown lists**.

## vehicle-record | Vehicle record
needs: fleet, vehicles
views: fleet, vehicles
about: How to use a lease vehicle's record: stage, checklist, agreement, purchase orders, driver history and changing the driver, mileage, connected car figures.

The vehicle record is one window with everything about a lease vehicle. Open it by clicking a card on the **Lease fleet** board, or on the **Vehicles** screen by expanding a vehicle and pressing **Open record**. It also opens from a vehicle row in a client's **Overview**, and on its own after a quote is accepted.

The stage bar runs across the top: click a stage and confirm to move the vehicle there.

### Summary and Agreement
**Summary** has the current stage's checklist to tick off, a **Move to** button for the next stage, and the vehicle, client, driver, funder and dealer details. **Open the order** goes to the order the vehicle came from. **Agreement** holds the lease itself: the terms in force with rentals, fees and profit, the buttons **Extend** and **Amend**, and every agreement the car has had. It has its own guide topic, Agreements.

### Raise and print a dealer purchase order
1. On the **Purchase orders** tab press **+ New purchase order**. For a dealer set as taking orders online or through the funder, the tab says no PO is needed and offers **Raise a PO anyway**.
2. Type the dealer's quote reference if you have one and press OK (Cancel raises nothing).
3. The PO gets its number and is filled in from the record, including the funder's registration and invoice addresses and the driver's delivery details.
4. It opens in a new tab — press **Print / save as PDF**, then send it to the dealer yourself.
5. Press **Mark sent** once it has gone, and **Dealer confirmed** when the dealer returns it. Confirming moves a vehicle at Order to dealer on to Order confirmed.
6. **Print / PDF** prints it again. **Cancel** cancels a PO that is not yet confirmed.
7. **Changes**, beside **Print / PDF**, shows who raised the PO, who marked it sent or confirmed, and anything changed on it since.

The funder's two addresses come from the funder's account, under **Other addresses**, saved as **Registration (prints on POs)** and **Invoice (prints on POs)**. A missing one prints as a dash.

### See who has the car, and who had it before
The **Driver history** tab keeps one dated entry for each stretch: who had the car, or why nobody did, from and to. The sentence at the top says who has it now and since when; the table runs newest first.
- A stretch nobody has accounted for shows in its place as an amber **Not recorded** row, so a gap is never hidden.
- Pick a date beside **Who had it on** to see who had the car that day. The entry is marked.
- Click an entry to open it. It shows who entered it and when, and every change made since: the old value, the new value and the name of the person who made it. An entry that has been changed carries a **Changed** tag.
- **Download this history** saves the car's history as a spreadsheet file.

### Change the driver
1. On **Driver history** press **Change driver**. On a car with no history yet the button reads **Start the history**.
2. Under **Who has it from this date?** pick the driver (the list shows the client's contacts), or one of the nobody choices, such as a pool car or a car between drivers.
3. Set the date it starts. Optionally choose **Why** and type the **Miles at handover**.
4. Press **Save the handover**. The last entry ends the day before, so no day is left out or counted twice. The miles go into the mileage log, and the driver shown on the vehicle changes to match. A handover dated ahead takes effect on its day.

A handover has to be dated after the day the last entry starts. To change anything earlier, correct the entry.

### Fill a gap, correct or remove an entry
- **Fill this gap** on a Not recorded row opens the form with the gap's dates. Say who had the car, or that nobody did, and save. If more than one person had it in that time, save the first and fill what is left.
- **Correct this entry** (open the entry first) changes who had it, the dates, the reason or the miles. Press **Save the correction**. What it said before stays in the entry's list of changes.
- **Remove this entry** takes a wrong entry out of the history. A reason is needed. Nothing is deleted: the entry moves to the removed entries at the bottom of the tab, where **Put back** restores it.
- Two entries can never cover the same day. If the dates overlap another entry the save is refused, and the message gives the other entry's dates.

### When the car goes back
Press **Car has gone back**, give the **Last day**, the reason, and the miles if you have them. That ends the car's history. **Hand it to a driver again** starts it again if the car stays on after all.

The P11D report and the **Who had it?** window on Vehicles are answered from this history. Once a car has a history its driver is changed here; the Driver box on the vehicle form is locked.

### Log mileage and read the projection
1. On the **Mileage** tab enter the **Date**, **Odometer (miles)** and **Source**, then press **+ Add reading**.
2. The projection shows **Latest**, **Average** (miles a year), **Projected at end** of the term, **Allowance**, **Position** (percentage over or under) and **Excess cost**. A warning appears when it is heading more than 10% over or under.

### Connected cars and the Connection tab
Some cars report their own figures. On a connected car those figures simply appear where the ordinary ones do, with a small mark beside them (a ring, unless you have chosen another in Settings).
1. On the **Summary** tab a connected car shows its Mileage, and when the car sends them its Battery or Fuel, Range, Service due in, Warning lights and **Last known location**. On the **Mileage** tab the car's own readings sit in the log as From the car, and count towards the projection like any other reading.
2. The small mark beside a figure means it came from the car itself. It is a ring that turns slowly unless you have picked a different one: open **Settings** and look for **Connected car mark** under **Your account**. Rest the pointer on it (or tap it) to see when the car said it. The mark turns grey when the reading is more than a week old. The same mark beside the registration means the car is connected.
3. Opening a connected car's record brings its figures up to date on its own, at most every half hour. A parked car can go hours or days without sending anything, so the time on the mark is when the car last said it, not when you looked.
4. The **Connection** tab holds the rest: whether the car is connected, when it was last heard from, its **VIN**, and under **Everything the car reports** the newest value of each thing the car sends with the time the car said it. **Show every reading** lists the earlier ones too.
5. Press **Refresh** on the **Connection** tab to look for newer figures straight away. If it cannot, the reason is shown under the buttons, for example that connected-car data has not been switched on for that client yet.
6. **Mark as connected** and **Mark as not connected** set the mark by hand. A connected car is known by its VIN, so a car with no VIN shows a note asking for one; add it with **Edit all fields**.

What a car can report depends on its maker, so the list differs from car to car. Figures arrive in miles and percent. Readings from the car cannot be typed in or changed; a mileage you have read yourself goes on the **Mileage** tab as before. Where a car sends its position, the **Summary** tab has a **Last known location** section at the bottom: a map with the car marked on it, when it was last heard from there, and which way it is facing if the car says. **Day** and **Night** change the look of the map, and + and − zoom. The arrows button above them opens the map to fill the whole window (hover says **Full screen**); **Close** or the Esc key puts it back, and while it fills the window the mouse wheel zooms. Under the map is the position itself, and **Map** beside it opens that spot on a full map in a new tab. If the map cannot be drawn, the position and **Map** are still there. It is the last place the car reported, not a live track, and only the latest position is kept: there is no history of where a car has been. The same goes for the start and end of its last trip and its speed, which sit on the **Connection** tab.

### The record of a car on short hire
A car on short hire has a simpler record, because it belongs to the supplier and follows its booking. Open it from **Vehicles** with **Open record**.
1. The top line says who has the car, since when and when it is due back, with **Open the booking** beside it.
2. **Summary** shows the car, and the client, driver, supplier and dates of the hire. **Times hired** counts the bookings it has been out on.
3. **Bookings** lists every booking for the car; click one to open it.
4. **Fines, claims & moves** works as it does for a lease vehicle.

There is no stage bar and no **Edit all fields** on this record: to change anything, change the booking.

### Milestones and history
**Milestones** lists every key date, plus the renewal date, which is the day the agreement is due to end, and first MOT due. **Fines, claims & moves** lists the fines, accident claims and movements recorded against the registration.

### Good to know
- The projection needs 30 days of data: two readings at least 30 days apart, or one reading at least 30 days after the delivery date.
- **Fines, claims & moves** is empty until the vehicle has a registration, and its rows are for reading only.
- A raised PO and a mileage reading cannot be edited or deleted here. For a wrong PO, cancel it and raise another.
- A driver history entry can be corrected or removed, never deleted, and every change is kept with a name against it.
- A car on short hire has no Driver history tab: its bookings are its history.
- **Changes** at the foot of the record, beside **Documents**, shows who changed the vehicle's details and when, with the old value and the new one. A car on short hire has no **Changes** button.
- A vehicle that has been extended or amended cannot be removed from the Vehicles list: its agreements are kept.
- If a PO does not open to print, allow pop-ups.

## agreements | Agreements: extend, amend or correct a lease
needs: fleet, vehicles
views: fleet, vehicles
about: The Agreement tab on a lease vehicle's record: the terms in force, extending when it runs out, amending part-way through, correcting a mistake, and the history kept.

The **Agreement** tab on a lease vehicle's record holds the lease itself: who funds it, for how long, the rentals, the mileage and the fees. A car can have more than one agreement over its life, one after another, and every one is kept. Open the vehicle's record from **Lease fleet** or **Vehicles** and click **Agreement**.

### Read the tab
1. The sentence at the top says what the agreement is, who it is with, how long it runs, from and to, and how long is left. The rental a month and the miles a year are beneath it.
2. If the end date has passed and the car is still on fleet, the box turns amber and says how many days ago it ended. Extend it, or move the car to Off hire when it goes back.
3. Under the sentence are the figures of that agreement: term and mileage, payment profile, rentals, commission, fees and profit, then the funder, its reference, excess mileage and the payments.
4. **History** lists every agreement the car has had, newest first. Tags say where each stands: **In force**, **Planned** (agreed but not started), **Not started** (waiting for the car to be delivered) and **Changed** (corrected since it was entered). One that has ended shows why under its end date.
5. Click a line to open it. It shows who entered it and when, every correction since with the old value, the new value and who made it, and its own figures.

### Extend an agreement that is running out
1. Press **Extend**.
2. **Starts on** is already the day the current agreement is due to end. Type a number under **For how many months**, or pick the end date under **or until**.
3. The rentals, miles a year, excess mileage and management fee are carried in. Change any that are different. Commission, set-up fee and the funder reference start empty, because they belong to the extension.
4. Press **Save the extension**. The current agreement ends the day before, so no day is left out or counted twice, and the vehicle's renewal date moves to the new end.

An extension dated ahead waits as **Planned** until its day comes. The sentence says what is coming, and Extend and Amend are not offered while one is waiting.

### Amend an agreement part-way through
This is for a change the funder has agreed during the agreement, such as a new mileage or rental.
1. Press **Amend**.
2. **New terms start on** is today unless you change it. It has to be after the day the current agreement started.
3. Change only what is different. Typing a new **Term (months)** moves **Due to end**, counted from the day the agreement began.
4. Press **Save the amend**. The agreement is re-written from that date, and what it said before stays in the history.

### Correct a mistake
Use this to put right something entered wrongly, not for a change agreed with the funder.
1. Open the agreement in **History** and press **Correct this agreement**.
2. Change the boxes and press **Save the correction**. What it said before is kept with your name and the time.

The start date is not a box. A car's first agreement starts on the vehicle's delivery date, and an extension or an amend starts where the one before it stops.

### Remove a wrong extension or amend
Open it in **History**, press **Remove this extension** or **Remove this amend**, say why, and press **Remove the extension** or **Remove the amend**. The agreement before it carries on as if this one had never been entered. The removed one is listed under the history with who removed it and why. It cannot be put back: make it again with Extend or Amend.

Only the latest extension or amend can be removed. A car's first agreement cannot be removed, only corrected.

### How it fits with the rest
- A car's first agreement makes itself from the lease terms on the vehicle: the funder, the term or a rental, typed on the vehicle form or copied from the quote when an order is won. A car with none says **No agreement yet.** Press **Add the terms** to open the vehicle form on its **Contract** tab.
- It starts running on the vehicle's delivery date. Before that the sentence says it has not started. It ends when the vehicle's **De-hire date** is filled in.
- The lease figures on the vehicle form, the Vehicles list, Lease fleet and the CRM dashboard are those of the agreement in force, and follow it. Changing a lease box on the vehicle form corrects the agreement in force.
- On the **Mileage** tab an extended car is measured across all its agreements, so the allowance is each one's added together.

### Good to know
- Nothing is ever deleted. An agreement can be corrected, ended or removed from the history, and each change keeps a name and a time.
- A vehicle that has been extended or amended cannot be removed from the Vehicles list.
- A car on short hire has no Agreement tab: its terms are its booking's.
- If the tab says extending and amending is being switched on, it is showing the figures held on the vehicle, and the buttons appear once it is on.

## documents | Documents on a record
needs: accounts, contacts, vehicles
views: accounts, contacts, vehicles
about: How to add, open or remove a file kept against an account, contact or vehicle, and where the Documents button is.

Files such as quotations, contracts, driving licences and photos can be kept against a record. Open the row of an account, contact or vehicle and click **Documents**. The same window opens from the client overview, the full vehicle record, a lease order and a driver onboarding case.

### Add a document
1. Click **Documents** on the record.
2. Choose the **Document type** first: Quotation, Funder quote / worksheet, Purchase order, Order confirmation, Contract, Signed contract, V5 / registration, Driving licence, Delivery note, Invoice, Photo, Correspondence or Other. It applies to the files you add next.
3. Click **Add files** and pick one or more files, or drag files into the box.
4. The files appear in the list underneath, newest first, with their type, size and date.

### Open a document
1. Click **Documents** on the record.
2. Click **Open** beside the file. It opens in a new browser tab.

The link behind an opened file only lasts five minutes. If the tab has been left and no longer loads, come back and click **Open** again.

### Remove a document
1. Click the cross beside the file (**Remove from this list (the file is kept)**).
2. Confirm.

The file disappears from the list. The file itself is kept by the system, but there is no button to bring it back, so only remove what you mean to.

### Why can't I see a document I added?
Documents belong to the record they were added on. A file added on a vehicle does not show on the client's account or the driver's contact, and the other way round. Look on the record where it was added. The account card and the client overview share one list; the vehicle card and the full vehicle record share another.

### Good to know
- Each file can be up to 25MB. A bigger one is refused with a message and the others still upload.
- Several files can be added in one go; they all take the document type chosen at the time.
- The type and name cannot be changed after a file is added. To correct a type, remove the file and add it again.
- A file cannot be moved or copied to another record from this window.
- An empty list says **No documents yet**.

## changes | Changes: who changed what on a record
needs: accounts, contacts, vehicles, fleet, orders
views: accounts, contacts, vehicles, fleet, orders
about: The Changes button on a lease vehicle, account, contact, lease order, quote or purchase order: who changed which box, when, old and new values, and why some are signed Orbis.

A log is kept of every change made to a lease vehicle, an account (a client, supplier, funder or dealer), a contact, a lease order, each quote on an order and each purchase order on a vehicle. The **Changes** button shows that log for one record, in plain words. It only shows: nothing can be edited or removed there.

### Open it
1. Find the record. **Changes** sits straight after **Documents**: on the opened-out row of an account, a contact or a lease vehicle, at the foot of the full vehicle record, at the foot of a saved order, and at the foot of the client overview.
2. Click **Changes**. A window opens with the record's name in its title and **Who changed what, and when** under it.
3. Click **Close** when done.

A quote and a purchase order each have their own **Changes** button:
- A quote: open the order, and in the row of buttons under the quote press **Changes**, straight after **Covase quotation**. The window is titled with the quote number.
- A purchase order: open the vehicle record, go to the **Purchase orders** tab and press **Changes** on the purchase order, straight after **Print / PDF**. The window is titled with the PO number.

### Read it
- The first line answers the usual question: who changed the record last, on what date and at what time, and how many changes have been logged.
- Under it the changes run newest first, grouped by day: **Today**, **Yesterday**, then dates.
- Each entry starts with the time and the name of the person who made the change.
- Under the name is one line for each box that changed: the box's name as it reads on the form, the old value, an arrow, then the new value in bold. An empty value reads **blank**.
- Clients, funders, dealers and drivers are shown by name. Dates are day, month, year. Money is in pounds.
- A record made since the log began has a first entry saying it was added. For a purchase order that entry reads **Raised this purchase order.**
- Marking a quote as sent, accepting it, or marking a purchase order as sent or confirmed reads as its **Status** changing. The entry's own time is when it happened.

### Entries with a tag beside the name
Some changes are not typed into the record itself. The system makes them because something else changed, and says so with a small tag beside the name:
- **through the agreement**: an agreement was extended, amended or corrected on the **Agreement** tab, and the vehicle's lease figures followed. The name is the person who changed the agreement.
- **through the driver history**: the driver was changed on the **Driver history** tab, and the vehicle's driver followed.
- **kept in step with another change**: the same idea, for anything else.
- **a change dated ahead came into effect**: an extension, an amend or a change of driver was entered with a date in the future, and that day has come. Nobody pressed anything on the day, so the entry is signed Orbis and not a person.

### Other names an entry can carry
- **Changed in the database**: the change was made directly in the database, not through a screen.
- Automation: a background job made the change.
- **Not recorded**: the log has no name for that change.

### Why does it say nothing has changed?
The log for vehicles, accounts, contacts, orders, quotes and purchase orders began on 18/12/2026. Changes made before then were not recorded, so a record nobody has changed since says that nothing has changed since the log began. The note at the foot of the window gives the same date.

### Good to know
- Short-hire cars have no **Changes** button. Their details come from the booking, so look at the booking.
- A lease vehicle's agreements and drivers also keep their own fuller history, entry by entry, on the **Agreement** and **Driver history** tabs. **Changes** shows what happened to the vehicle's own boxes.
- Only boxes whose value really changed are listed.
- A change to an account's billing set-up reads as a list of the parts that changed, such as purchase orders or management fee, without the figures.
- A tick on a stage checklist reads as the checklist being updated, without saying which line.
- A very long log shows the latest 300 entries and says so at the foot.
- Bookings, movements, fines, claims and invoices are not in this log.
- A quote or a purchase order that has been deleted has no button to press, so its changes cannot be read on screen.
- Nobody can edit or empty the log from the screens.

## orders-and-quotes | Orders and quotes
needs: orders
views: orders
about: How to add a lease order, add or read in a funder quote, print the Covase quotation, and accept a quote so the vehicle is created.

**Orders** in the sidebar is the board of lease enquiries, from first enquiry to won or lost. Click a card to open an order and its quotes.

### Add an order
1. Press **+ New order**. The same button is on the **Lease fleet** screen.
2. Choose the **Client account** (required), then the **Driver** and **Contact** — both lists show that client's contacts.
3. Fill in the rest as far as you know it and press **Save order**. The order gets its reference and reopens with its quotes.
4. You do not have to save first. Once the client is chosen, pressing **Read Lex worksheet** or **+ Add quote by hand** on a new order saves the order for you and carries straight on. With no client chosen it asks for one and nothing is saved.

### Move an order along
1. Drag the card to another column, or press the arrow button on the card (to **Quoting**, then **Proposal sent**). On a phone, press **Move** on the card.
2. Moving to **Lost** asks why — type Price, Funder declined, Client went elsewhere, No longer needed or Other. The reason shows on the card.
3. An order only becomes **Won** by accepting a quote; dragging a card to Won just opens the order.

### Add a quote by hand
1. Open the order, or start a new one and choose its client, and press **+ Add quote by hand**.
2. Fill in **Vehicle**, **Contract** and **Money (monthly, ex VAT)**. A new quote starts with a £250 set-up fee and a £15 a month management fee — change them if they differ.
3. **Worked out (not typed)** at the bottom updates as you type: **Total rental** (finance + service), **Unreclaimable VAT** (for a car, half the VAT on the finance rental; nil for an LCV), **Effective rental** (total rental plus that VAT), **Mgmt fee profit** (fee × term) and **Total profit** (commission + set-up fee + management fee profit + other revenue − costs).
4. Press **Save quote**.

### Read a Lex worksheet into a quote
1. Open the order, or press **+ New order** and choose the **Client account**. Then press **Read Lex worksheet** and choose the worksheet PDF. A new order is saved first, on its own.
2. The system files the PDF in the order's documents and opens a new quote filled in from it.
3. Fields with a teal name came from the worksheet. To leave one out, click its name: the name is struck through and the box goes back to its starting value or blank. Click again to put the worksheet value back.
4. Read the "please check" box at the bottom — it lists anything the reader could not place or that does not add up. Nothing is guessed.
5. Press **Save quote**.

### Print the Covase quotation and mark it sent
1. On the quote, press **Covase quotation**, then **Print / save as PDF** in the new tab. Send it to the client yourself — the system does not email it.
2. Back on the quote, press **Mark sent to client**. The order moves to Proposal sent.

### Accept a quote
1. On the quote the client chose, press **Client accepted — create vehicle** and confirm.
2. The order moves to Won, the other quotes are marked superseded, and a vehicle record is created at the Order to dealer stage with the order's and the quote's details copied in. The vehicle record opens straight away; later, the chosen quote has an **Open vehicle** button.

### Good to know
- Saving the first quote moves an order from Enquiry to Quoting on its own.
- **Delete** removes a quote for good; the accepted quote cannot be deleted.
- Fields you leave out start left out on the next worksheet read on that computer.
- Choosing Lost in the order's **Stage** box does not ask for a reason — move the card on the board to record one.
- **Changes** at the foot of a saved order shows who changed the order and when, with the old value and the new one. A new order has no **Changes** button until it has been saved.
- Each quote has its own **Changes** button, straight after **Covase quotation**: who changed that quote and when, with the old value and the new one.
- What a funder's worksheet wording means is set under **Funder rules** (in Settings, or on the CRM dashboard).

## lease-fleet | Lease fleet
needs: fleet
views: fleet
about: How to use the lease fleet board: find a vehicle, move it to the next stage, what dates get filled in, and the stage checklist.

**Lease fleet** in the sidebar is a board of lease vehicles by stage, from the order going to the dealer through delivery and payout to on fleet and off hire. Click a card to open the vehicle record.

### Find a vehicle
1. Type in the search box — it looks at registration, client, driver and make / model.
2. The board normally shows only vehicles still on order (the columns up to **Order complete**). Press **Show on fleet & off hire** to add those two columns; press it again to hide them.
3. A vehicle with no registration yet shows as **Reg TBC**. Cancelled vehicles are not shown.
4. A small mark beside the registration (a ring, unless you chose another in Settings) means the car is connected and reports its own figures; rest the pointer on it to see when it was last heard from. Press **Connected cars only** to see just those; press it again for all of them.

### Start a new lease order from here
1. Press **+ New order** at the top of the board. It opens the same new order window as the **Orders** screen.
2. Choose the **Client account**, then press **Read Lex worksheet** or **+ Add quote by hand** to start the quote. The order is saved for you when you do.
3. The button only shows if you can open the Orders screen. The order itself is kept on the Orders board until a quote is accepted; then its vehicle appears here.

### Bring cars in from Dynamics
Fleet cars that are still only in Dynamics can be brought in a few at a time.
1. Press **Bring in from Dynamics** (it is also on the **Vehicles** screen).
2. Type or paste the registrations, one per line, and press **Look up**.
3. Each car is listed with its client, driver and VIN. New means it will be added; Already here means the vehicle exists and only its empty boxes will be filled in, nothing typed is overwritten. A registration Dynamics does not have, or has more than once, is skipped.
4. Cars that Dynamics does not have as On Fleet start unticked; tick one to bring it in anyway. The Notes column says when a client is not linked to an account here or the VIN is missing.
5. Press the **Bring in** button. Tick **Mark them as connected** first only for connected cars that were not recognised on their own.

For connected cars, choose the **Client** at the top first. Then you can paste VINs instead of registrations, or press **Add this client’s connected cars** to put every connected car not yet here into the box (60 at a time). A connected car is shown with the mark, is marked as connected when it comes in, and has its first figures fetched straight away. A connected car that Dynamics does not have still comes in, with only its make, model and VIN.

A car that is On Fleet in Dynamics arrives in the **On fleet** column, so press **Show on fleet & off hire** to see it. The driver is added to Contacts if they are not there already. Nothing is changed in Dynamics.

### Move a vehicle on
1. Drag the card to another column, or press the arrow button on the card, which names the next stage. On a phone, press **Move** on the card and pick the stage.
2. You can also do it inside the vehicle record: click a stage on the bar across the top and confirm, or press the **Move to** button on the **Summary** tab.
3. The system fills in today's date for that stage's milestone, but only if the date is empty:
   - **Order to dealer** — Order to dealer date
   - **Order confirmed** — Order confirmed date
   - **Contracts sent** — Contracts sent date
   - **Contracts signed** — Signed contracts received date
   - **Delivered** — Delivery date
   - **Sent for payout** — Sent for payment date
   - **Order complete** — Paid out date
   - **Off hire** — De-hire date
   - **Delivery booked** and **On fleet** fill in no date.
4. Moving to On fleet changes an ordered vehicle's status to active. Moving to Off hire sets its status to de-hired.

### Work through the stage checklist
1. Open the vehicle. The **Summary** tab lists what to do at the current stage.
2. Tick each item as it is done; the date you ticked it shows beside it. Untick to clear it.
3. The card on the board shows progress, for example 1/3.

The checklist for Order to dealer depends on how the dealer takes orders. That is set on the dealer's account, in **How they take vehicle orders**: **Emailed purchase order** (also used when nothing is set), **Their online platform** or **Ordered by the funder**.

### Good to know
- A vehicle arrives on the board on its own, at Order to dealer, when a quote is accepted on an order.
- Ticking the checklist does not move the stage, and the stage can be moved without every item ticked.
- A card with a red left edge has sat in the same stage for 14 days or more. The card also shows the expected delivery date and how many days it has been in the stage.
- The tiles show **On order** (not yet delivered), **Stuck 14+ days**, **Deliveries next 30 days** and **On fleet**.
- An older vehicle that has never had a stage set is placed by its dates. Its record says so under the stage bar; click a stage there to set it. Until then it shows no days-in-stage count.
- Cards in On fleet have no arrow button. To take a vehicle off hire, drag the card, use **Move** on a phone, or click **Off hire** on the stage bar in the record.
- A date that is already filled in is never overwritten by moving the stage. To correct a date, open the record and use **Edit all fields**.

## crm-dashboard | CRM dashboard and client overview
needs: crm-dashboard
views: crm-dashboard
about: What each panel of the CRM dashboard shows, how to export the P11D report, what Funder rules is, and what the client overview window shows.

The CRM dashboard is a read-only summary of the lease side: orders, vehicles on order, deliveries, renewals, profit and mileage. Open **CRM dashboard** in the sidebar. The client overview is a separate window that gathers everything held for one company.

### Read the dashboard
- **Order pipeline**: how many lease orders sit at each stage (Enquiry, Quoting, Proposal sent, Won, Lost) and the profit on them.
- **Vehicles on order by stage**: vehicles not yet on fleet, counted by stage. **stuck 14d+** in red means that many have sat at that stage for 14 days or more.
- **Deliveries due in 30 days**: vehicles on order whose expected delivery date is in the next 30 days or already past.
- **Renewals in the next 6 months**: on-fleet vehicles by renewal date, which is the day the agreement is due to end. A car whose date has already passed is marked **Past its end**: extend its agreement, or move it to Off hire when it goes back.
- **Profit won by month**: profit on orders won, month by month.
- **Mileage more than 10% off allowance**: vehicles whose mileage readings project more than 10% over or under the contract allowance.

Click a row under deliveries, renewals or mileage to open that vehicle's full record. Click **Refresh** to read the figures again.

### Export the P11D report
1. Click **P11D report (CSV)**. The **Who had it?** window opens on **Reports**.
2. Under **P11D** choose the **Tax year** (it offers the last complete one) and, for one client only, the **Client**. Press **Download**.
3. A spreadsheet file downloads with one row for each stretch a driver had a leased car in that tax year (6 April to 5 April): client, driver, employee number, registration, vehicle, fuel, P11D value, CO2, EV range, first registered, the dates and days the car was available, and driver contribution. Time when nobody had the car, and cars on short hire, are left out.

If it says **No driver had a leased car in that tax year yet**, no driver history covers that period. The history is kept on the full vehicle record, under **Driver history**; choosing a driver on the vehicle form alone is not enough.

### Change the funder rules
**Funder rules** tells the system what the wording on a funder's quote worksheet means, so a worksheet can be read into a quote. Each line lists the label the funder prints for that item. Change a label if the funder changes its paperwork, then click **Save rules**. **Reset to default** puts the standard rules back.

### Open the client overview
1. Open **Accounts** in the sidebar and open the company's row.
2. Click **Overview**.

The top shows **On fleet**, **On order**, **Monthly rentals**, **Open orders**, **Active hires** and **Open fines**. Below are the company's **Contacts**, **Vehicles**, **Orders**, **Short hires**, **Movements**, **Fines & penalties**, **Accident claims** and **Documents**. Click a vehicle to open its full record. At the bottom, **Documents** opens the account's files, **Edit account** opens the account form and **+ New order** starts a lease order for that client.

### Good to know
- Nothing on the dashboard can be edited; it reflects what is on orders and vehicles.
- The mileage panel stays empty until mileage readings have been added on vehicle records.
- The overview lists the first 40 contacts and the latest 30 short hires, movements, fines and claims; the number in brackets is the total.
- A contact or vehicle only shows in the overview when it is linked to that account.
- **Changes** at the foot of the overview shows who changed the account's details and when.

## choice-lists | Choice lists
needs: choice-lists
views: choice-lists
about: How to import a funder ratebook, work out whole-life costs, apply a client policy and produce the driver choice lists.

A choice list is the set of cars a client's drivers may pick from, with the cost to the company worked out for each. Open **Choice lists** in the sidebar.

WLC (whole life cost) is what a car costs the company each month: rentals, VAT that cannot be reclaimed, lease rental restriction, employer's NI, and fuel or electricity, plus insurance when the client's policy asks for it. BIK is the company car tax percentage for a tax year. P11D is the list value that tax is worked out on.

### Import a ratebook
1. Press **Import ratebook** and choose the funder's CSV or Excel file.
2. A message says how many rows were read. If a column the system needs is missing, it names it and reads nothing.

### Choose the term, mileage and policy
1. Pick a client policy in **Policy**, or leave **No policy (whole life cost only)**.
2. **Term** and **Mileage** offer what the ratebook holds. Picking a policy sets them to the policy's own when the file has them.
3. **Show** switches between **On the list**, **Left off**, **Everything** and **Selected**.

### Read, sort and filter the table
1. Click a heading to sort; click again to reverse. It starts cheapest first by **WLC / month**.
2. The box under each heading filters that column. Type words (all must appear), or on number columns a figure or forms like >300, <500, >=300, <=500 or 300-400. BIK columns are filtered in percent.
3. The search box at the top matches every word, in any order, across make, model, fuel, body, grade and notes. **clear all** empties the search and filters.
4. To see why a car is missing, set **Show** to **Everything** and read the **Notes** column.

### Adjust selected cars
1. Tick up to 10 cars in the first column and press **Adjust selected**.
2. Type a new P11D value, annual mileage, finance rental (before commission), service rental or commission. The comparison updates as you type.
3. Press **Save**. Adjusted cars get a pencil mark. To undo, press **Reset** on a car or **Reset all to ratebook**, then **Save**.

### Set up or change a client policy
1. Press **New policy**, or pick one and press **Edit**.
2. Fill in the name, client, delivery date, term and mileage; payment profile and commission; grades and budgets; allowed fuels, minimum ranges, maximum CO₂ and P11D, brands and wording to leave off; and the driver list options.
3. **VAT the client can reclaim %** starts at 100, which suits a fully VAT-registered client: only the half of the finance rental's VAT that nobody can reclaim on a car is counted as a cost. Type 0 for a client that reclaims no VAT at all (a charity, for example) and all the VAT on the finance and service rentals goes into the whole life cost. A partly exempt client sits in between.
4. **Insurance £ per year, per car (0 = leave out)** adds a yearly insurance cost to every car, spread across the months. When it is set, the table gains an **Insurance** column.
5. **Budgets are** says what each grade's budget is measured against: **Whole life cost per month**, **Whole life cost per year**, or **Whole life cost over a set term**. For a set term, type the number of months in **Budget term (months)**, for example 36 for a client that budgets over three years; left blank it uses the lease term. The figure is the monthly whole life cost times that many months, and the table shows it in its own column.
6. Press **Save policy**. **Delete policy** removes it.

### Rearrange the policy form (admins only)
An admin can change where the boxes sit on the policy form, as on most forms. Switch **Form layouts: Off** to on in the Customise look panel at the foot of the sidebar, open a policy and press **Edit layout** at the top of the window. Policy name, term, mileage and the grades cannot be hidden. Changing the layout only moves boxes; it never changes what a policy works out. The full steps are under Customise look.

### Update tax tables and fuel prices
1. Press **Tax tables**.
2. Press **Fetch latest prices**, or type the petrol, diesel and electricity prices in with their as-of dates.
3. Change BIK percentages in the grids; **Add a tax year** copies the last year for you to correct.
4. Press **Save**.

### Produce the outputs
1. **Working sheet** downloads a spreadsheet with all the sums for the cars on the list at that term and mileage. Cars the policy leaves off are not in it; to see those and why, set **Show** to **Left off** on screen.
2. **Driver lists** opens a printable page, one list per grade; **Driver lists XLSX** downloads the same as a spreadsheet.

### Good to know
- Driver lists show the vehicle, P11D, BIK percentage and the driver's monthly tax only. They never show the cost to the company.
- The ratebook and your adjustments are kept on this computer only. Policies and tax tables are shared with everyone.
- The box above the table gives the file name, how many cars are on the list and why others were left off.
- The table shows the first 600 cars. Filters and search do not affect the downloads.
- A red line in the status box warns when fuel prices are over a week old or the electricity price predates the current quarter.
- A plug-in hybrid with no electric range, or a car with no CO₂ figure, is left off as needing data, never guessed.

## mileage | Mileage calculator
needs: mileage
views: mileage
about: How to work out a lease car's predicted end-of-contract mileage for a mileage amend, and copy the summary for the lease company.

The mileage amend calculator predicts what a lease car's mileage will be when its contract ends, at the rate it has been driven so far, ready to send to the lease company. Open **Mileage** in the sidebar.

### Look the car up
1. Start typing in **Registration**. After two characters it searches Dynamics and lists matches, cars on fleet first.
2. Click the right car, or press Enter to take an exact match straight away.
3. **Delivery date**, **Term (months)** and **Annual mileage (contracted)** are filled in from Dynamics, and the car's driver, client, funder and fleet status are shown. If Dynamics is missing one of the three, a message says which and you type it in.

If it says **Not found in Dynamics**, or the search fails, type the contract details in by hand; the calculator still works.

### Enter the reading
1. Check **Contract end**. It is worked out as delivery date plus term; overtype it if the real end date differs.
2. Type the odometer figure in **Current mileage**.
3. Set **Date of reading**. It starts as today.

The result appears as soon as the boxes are filled; there is no button to press.

### Read the result
- **Predicted end mileage**: the reading, plus the daily rate so far carried on to the contract end. Underneath is the figure rounded up to the next 1,000.
- **Contract allowance**: annual mileage times the term.
- **Over allowance by** or **Under allowance by**: the difference in miles and as a percentage.
- **Running at**: the rate per year and per month, and the revised annual mileage over the whole term.
- The table underneath shows the working. An **Excess** line estimates the excess mileage cost when the car is over and Dynamics holds an excess rate.

### Copy the summary
1. Click **Copy summary for the lease company**.
2. Paste it into your email. It gives the vehicle, the funder's quote number as their reference, the driver, the delivery, term and contract end, the current contract mileage, the current mileage and date, and the predicted end mileage.

### Good to know
- Nothing is saved. The figures go when the page is reloaded or another car is picked, and the reading is not added to the vehicle's mileage log.
- Every figure from Dynamics can be overtyped. A note appears if the term you typed differs from Dynamics.
- A warning shows when the car has been out fewer than 60 days, because a projection that early can be well off.
- A warning shows if Dynamics does not have the car as On Fleet; check you picked the right one.
- The reading date must be after the delivery date, or no result is shown.
- If the reading date is after the contract end, the figure is the mileage at the reading, not a forecast.

## onboarding | Driver onboarding
needs: onboarding
views: onboarding
about: How to open and work a driver onboarding case: the board, checklist steps, Dynamics, booking a hire, the signed agreement and the calendar entry.

Driver onboarding keeps one case (numbered CVN-…) for each driver joining a client's car scheme, with a checklist. Open **Driver onboarding** in the sidebar.

### Read the board
Cases are not dragged. The lane is worked out from the checklist:
- **New** – no step done yet.
- **In progress** – some steps done.
- **Waiting on driver** – only steps marked **Waiting on driver** are left.
- **Done** – every step is done or not needed. The case closes itself and stays here for 30 days.

A card with a red left edge starts within 7 days (or has started) with a driver step outstanding. A "problem" warning means a step has failed, such as a licence check needing attention.

### Start a case
1. Click **New case**.
2. To save typing, paste the client's email into **Client's email** and click **Read email**. The system fills in what it finds and says what was missing.
3. Choose the **Client** and enter at least a name. **First name**, **Surname**, **Email** and **Mobile** are needed before Dynamics.
4. Set **How they get a vehicle** and **Car or van**.
5. Click **Save**. The case gets its number and the **Checklist** appears beside the details (below them on a narrow screen).

### Work the checklist
Each step says who does it: **Covase Tools does it** (a button on the step does the work), **You do it**, **Waiting on driver** or **Claude browser skill**.
- **Done** ticks a step by hand; the undo arrow (**Mark as not done**) reverses it.
- **Not needed** skips a step for this driver; the undo arrow brings it back.
- Change the vehicle route and save, and steps for another route are skipped for you.

### Find or create the driver in Dynamics
1. On the Dynamics step click **Find in Dynamics**.
2. Click **Use this** beside the right person. Gaps on the case (email, mobile, address) are filled from Dynamics; nothing you typed is overwritten.
3. If nobody is found, click **Create in Dynamics** and confirm. It needs first name, surname, email and mobile, and the client must be linked to Dynamics.

Either way the driver is added to Contacts and the step ticks itself. This step has no Done or Not needed button.

### Book a short hire
1. With the route set to Short hire, click **Book short hire** on the vehicle step.
2. A new booking opens with the client, driver, mobile, delivery address and start date filled in. Finish it and save.
3. The booking is linked to the case and the step ticked; **Open booking** then takes you to it.

For an existing fleet vehicle, enter **Registration (existing vehicle)**, save, then tick the step.

### Upload the signed agreement
On the agreement step click **Upload signed copy** and pick the file. It is filed under the case's **Documents** and the step is ticked.

### Add the start date to the calendar
1. Click **Add to calendar** on the calendar step.
2. Check **Calendar** (from the client's policy), **Date (all day)**, **Title** and **Notes**.
3. Click **Add to calendar**. An all-day entry is made and the step is ticked.

### Requests from the client portal
A case sent in by a client through the portal appears in **New** with a "portal" tag. Its checklist is built the first time you open it.

### Good to know
- No checklist means the client has no onboarding policy. Add one under **Client policies**, then save the case again.
- **Cancel case** (open cases only) takes a case off the board. Nothing is deleted, but no button brings it back.
- The calendar name must match an Outlook calendar exactly; entries go into the owner's Outlook, not your own.
- Only a booking made with **Book short hire** is linked to the case; an existing booking cannot be linked.

## onboarding-emails-and-policies | Onboarding: driver emails and client policies
needs: onboarding
views: onboarding
about: How to send the Driving for Business and short-hire emails from a case, and how to set up a client's steps, wording, documents and signature.

The two driver emails are sent from a case's checklist in **Driver onboarding**. Wording, attachments and signature come from the client's policy.

### Send a driver email
1. On the email step click **Preview & send**. The short-hire email is only offered once the hire is booked from the case.
2. Check **From**, **To**, **Cc**, **Subject** and **Message**. The driver's name, start date and vehicle paragraph are filled in. The Driving for Business email also carries their personal licence check link. The short-hire email takes the delivery date, time and address from the booking; pick **How long they keep the hire car**.
3. A blank line starts a paragraph; lines starting "1." or "*" become lists. **Rebuild from template** puts the standard wording back.
4. Under **Attachments**, untick any file you don't want sent.
5. Click **Send**. You are warned if a gap such as [time] remains.

The **Signature** comes from the policy and is added under the message; it cannot be edited here.

### See what was sent
The step is ticked and its line shows who the email went to, how many attachments and the date. No other list of sent emails is shown.

### Change a client's policy
1. Click **Client policies** (with the Settings permission, also in Settings as **Client onboarding policies**).
2. Pick the **Policy**, or click **Add a client policy**.
3. Set **Client account**, **Emails come from**, **Always copy in (optional)** and **Outlook calendar for entries**.
4. Paste your Outlook signature into **Email signature (added under every email from this policy)**.
5. Under **Steps, in order**: rename a step, choose who does it and when it applies, reorder with the arrow (**Move up**), take one out with the cross (**Remove**), or **Add step**.
6. Under **Documents** click **Upload documents**, then choose for each file which email, car or van, and which vehicle route. The cross (**Stop sending this file**) stops it being attached; the file is kept.
7. Edit each email's subject and message, the vehicle paragraphs and the hire-car sentences. Fill-ins, in curly brackets, are listed above each message.
8. Click **Save policies**; nothing is kept until then.

### Good to know
- Policy changes reach open cases. Wording, signature and documents apply to the next email sent. New, renamed or reordered steps show when a case is next opened or saved. A removed step stays on cases that have it.
- A step you add has no button that does the work; tick it with **Done** or **Not needed**.
- Claude's to-do list is a folded panel above the board, shown only while a case still has an old Drivetech step waiting. It is for Claude's browser skill; staff can ignore it.

## licence-checks | Licence checks (DVLA)
needs: licence-checks
views: licence-checks
about: How to run a DVLA licence check or send a driver their link, what the results mean, when a re-check is due and how to use the list.

DVLA checks for drivers and their nominees are run from an onboarding case, or by the driver through a personal link. **Licence checks** in the sidebar lists everyone's latest result and who is due again.

### Send the driver their own link
The Driving for Business email includes the link. Otherwise click **Copy driver link** on the case's licence step and send it yourself. It works for 30 days and only once.

### What the driver sees
A short page asks for their licence number and date of birth. They tick **I agree to this check.** and press **Agree and check my licence**, or press **I don't agree**. Under **Does someone else need to drive your company vehicle?** they can name a partner and get a link to pass on. They see a thank-you, never the result.

### Run a check yourself
1. On the case's licence step click **Run DVLA check**.
2. Choose **Who** (the driver or a nominee) and enter the names as on the licence, **Driving licence number (16 characters)** and **Date of birth**.
3. Choose **How did they agree?**, read them **What they agreed to**, and tick the box to confirm.
4. Click **Run check**. Checks are charged, so check the details first.

### Read the result
- **Passed** – valid, full licence with car entitlement; name and date of birth match. The step ticks itself and shows the next check date.
- **Needs attention** – the licence is not valid, not full, lacks car entitlement, or the name or date of birth doesn't match. The reason is shown; the step stays open until you tick **Done**.
- **Did not agree** – they pressed I don't agree; no check was made.
- **Didn't go through** – for example the licence number wasn't found. On their own link the driver can try again.
- **Waiting on DVLA** – click **Finish waiting checks** on the Licence checks screen.

### Use the Licence checks screen
1. Search, or filter to **Overdue or due in 30 days** or **Needs attention**.
2. **New link** shows on a driver's row once the re-check is overdue or due within 30 days; it copies a fresh link for you to send (it is not emailed).
3. Under **Billing**, pick a **Month** to see checks per client; **Download CSV** gives that month's detail.

### Good to know
- A re-check is normally due 12 months after a check with 0–4 points, 6 months with 5–8 and 3 months with 9 or more.
- A nominee's result is listed on the case but does not tick the licence step.
- Every check belongs to an onboarding case; nobody can be checked here without one.

## client-portal | Client portal
needs: onboarding, users
views:
about: What a client sees and can do in the client portal, what they cannot see, how to give a client a login, and what happens when they send a request.

The client portal is a separate, simpler site for a client's own staff. They follow their drivers' onboarding progress and send new driver requests there. It shows none of the staff screens.

### What a client sees
1. **Your drivers** lists each driver joining their vehicle scheme, with columns **Driver**, **Request**, **Start date**, **Overall**, **Licence check**, **Driver agreement** and **Vehicle**.
2. **Search name or reference** narrows the list; the dropdown beside it switches between **In progress** and **Everyone (incl. complete)**.
3. **Change password** and **Sign out** are at the top right.

### What the progress labels mean
- **Overall**: **Request received** (nothing started yet), **In progress**, **Complete**.
- **Licence check**: **Not started**, **Waiting on driver**, **Passed** or **Covase is looking into it**.
- **Driver agreement**: **Not started**, **In progress**, **Signed** or **Not needed**.
- **Vehicle**: **Not started**, **Being arranged**, **Arranged** or **Not needed**, with the delivery date when there is one.

### How a client requests a driver
1. They press **+ Request a driver** and choose **New starter**, **Opting in / role change** or **Returning starter**.
2. **First name**, **Surname**, **Work email**, **Mobile** and **Start date (or date eligible)** are needed; address, job title, employment, car or van, temporary car and notes are optional.
3. Or they use **Fill it in for me**: paste an email or note about the driver and press **Fill in the form**. Only empty boxes are filled, marked in teal for checking; anything already typed is left alone.
4. They press **Send request**. A thank-you message shows the reference and the driver appears in **Your drivers**. The form tells them they will get a copy by email.

### What a client cannot see
- Any other company's drivers.
- Notes, costs, or licence details beyond passed or being looked into.
- Bookings, invoices or any other staff screen. A client login that signs in at the staff address is sent straight to the portal.

### Give a client a login
1. In **Users** (admins only) press **+ Invite someone**.
2. Enter their name and email, set **Role** to **Client (client portal only)** and choose their **Company**.
3. Press **Send invite**. They get an emailed link, valid 7 days, choose a password and land in the portal.
4. A forgotten password works as for staff: **Forgotten your password?** on the portal's sign-in box.

### What happens on our side when a request comes in
1. A new case appears on the **Driver onboarding** board in the **New** lane, marked with a **portal** tag.
2. For three days the **Command centre** lists it under **Needs someone** as a new request from the client portal; it also shows in **Just in**.
3. Open the case to start work; its checklist of steps is built when it is first opened.
4. As the work is done, the client's **Your drivers** list shows the progress.

### Good to know
- A staff login that opens the portal is told the page is for client logins, with a link, **Open Covase Tools**.
- A client cannot edit or withdraw a request in the portal once it is sent.

## users | Users
needs: admin
views: users
about: Inviting staff and client logins, choosing what each can see, resending invites, password resets, switching logins off, and two-step sign-in.

Users is where admins create logins and decide what each person can use. Open **Users** in the sidebar, or press **Users** under **Your account** in **Settings**. Only admins see it. Each person chooses their own password from an emailed link.

### Invite a member of staff
1. Press **+ Invite someone** and fill in **Name** and **Work email**.
2. Leave **Role** as **User**, or pick **Admin (sees everything, manages users)**.
3. Under **Which parts of Covase Tools they can use**, leave **Everything** ticked, or untick it and tick individual screens. The **Settings and look** group at the end holds the tick for the Settings screen.
4. Under **Security and look**, tick **Two-step sign-in** or **Customise look** if wanted. **Batch PDF** in the same group gives that person the button on the Invoices screen that puts a run of invoice numbers into one PDF; it is off for everyone, admins included, until ticked.
5. Press **Send invite**.

### Invite a client (client portal login)
1. Press **+ Invite someone**, fill in name and email, and set **Role** to **Client (client portal only)**.
2. Choose their **Company**; they only ever see that company's drivers.
3. Press **Send invite**. Their link opens the client portal, not Covase Tools.

### What the invited person does
1. They get an email with a link that lasts 7 days.
2. It opens a welcome page showing their email. They type a **New password** (at least 10 characters) and **New password again**, then press **Save password and sign in**.
3. They land in Covase Tools, or in the client portal for a client. If the link has expired or been used, the page offers **Email me a new link**.

### Change, resend, reset
1. **Edit** on a row changes the name, role, ticks or company; press **Save**. The email cannot be changed. Changes apply the next time they open Covase Tools.
2. **Resend invite** shows for someone who has not yet chosen a password; any earlier link stops working.
3. **Send reset link** shows for everyone else. It emails a link, valid 24 hours, to choose a new password; the current one keeps working until they use it.
4. If an email could not be sent, a window shows the link itself: press **Copy link** and pass it on another way.

### Switch a login off, and two-step sign-in
1. **Switch off** signs the person out and stops them signing in; **Switch on** restores it. You cannot switch off your own login.
2. With **Two-step sign-in** ticked, they set up an authenticator app at their next sign-in and enter a code from it after their password every time.
3. For a lost or new phone press **Reset two-step** on their row; they set it up again at their next sign-in.

### Good to know
- The **Can see** column lists each person's screens and notes whether the login is switched off, invited but not yet set up, allowed to customise the look, or on two-step sign-in.
- Admins always see everything and can always customise the look. For a **User**, **Customise look** is a separate tick, never part of **Everything**; it lets them change the sidebar, fonts, card designs and dashboard widgets for everyone.
- Saving a **User** with nothing ticked asks you to confirm: they could sign in but would see nothing.
- You cannot remove your own admin role.

## settings | Settings
needs: settings
views: settings
about: What is on the Settings screen, who sees each part, editing email templates and reply-agent instructions, and managing dropdown lists.

Settings holds the wording and lists the system works from. Press **Settings** at the foot of the sidebar. It only shows if your login has the Settings permission (admins and **Everything** logins do).

### What is on the screen
- **Email templates**: **Hire booking request**, **Offhire request**, **Movement request**, **Fines driver emails**.
- **Reply agents**: **Hire reply agent** and **Movement reply agent**, the instructions the email assistants follow when reading supplier replies.
- **Set-up lists**: **Client onboarding policies** (if you can see Driver onboarding), **Funder rules** (if you can see CRM dashboard or Orders), **Tax tables, fuel and energy prices** (if you can see Choice lists) and **Dropdown lists** (admins only).
- **Shared service keys** (admins only): details for the outside services the system uses, saved once and shared with every login.
- **Test data**: a made-up fleet for trying the new screens on, hidden unless you switch it on for your own login. It only shows once an admin has added the test fleet (admins see it before that, to add it). See the Test data topic.
- **Your account**: **Change your password**, **Users** (admins only), **Sign out**, and **Connected car mark** for people who can open Lease fleet: five ways to mark figures that came from the car (**Ring**, **Signal**, **Thread**, **Edge**, **Spark**). Click one to choose it. The choice is kept on that computer only, and each mark moves briefly when a figure appears; the ring keeps turning slowly.

### Edit an email template
1. Press the template's row.
2. **Hire booking request**: change the **Subject line** and **Email body**. The toolbar gives bold, italic, underline, font, size, colour, lists and links. To drop in a detail from the booking, click where it should go and pick it from **Insert field:**. **Preview with sample data** shows how it will read.
3. **Offhire request** and **Movement request**: edit the plain **Subject** and **Body**. The words in curly brackets listed at the top are filled in from the job.
4. **Fines driver emails**: a **CC (comma-separated)** box, plus a subject and body each for the auto-pay and speeding emails.
5. Press **Save template** (**Save templates** for fines). **Reset to default** puts the standard wording back in the boxes; it is not kept until you save.

### Change a reply agent's instructions
1. Press **Hire reply agent** or **Movement reply agent** and edit the text.
2. Press **Save instructions**. They apply from the next reply the agent reads.

### Dropdown lists (admins only)
1. Press **Dropdown lists** and choose one under **List**. The line beneath says which form uses it.
2. Add an item: type it in **New item** and press **+ Add**.
3. Take one off: press **Hide**; **Show** brings it back. Items you added also have **Remove**.
4. Reorder with the arrows (**Move up**, **Move down**).
5. **Put this list back to standard** undoes every change to that list.
6. Press **Save lists**. Nothing is kept until you do.

### Good to know
- A template is only the starting wording; any email can still be changed in its send window before it goes.
- Templates, agent instructions and dropdown lists are shared: a change applies for everyone.
- Hiding or removing a dropdown item only stops it being picked for new entries. Records that already use it keep it.
- Items marked **Always on the list** cannot be hidden, because other parts of the system rely on them. Built-in items can be hidden but not removed or renamed, and a list cannot be left empty.
- Payment terms must contain a number of days; a preferred delivery time must be typed as HH:MM.

## test-data | Test data (the made-up fleet)
needs: settings
views: settings
about: The made-up test fleet for trying new screens: what the Test tag means, showing or hiding it on your login, adding it, and removing it.

Test data is a made-up fleet for trying the new screens on: three clients (Northfield Trust, Alder Tools and Brightwater Energy) with their people, vehicles, orders, quotes, purchase orders, agreements, driver histories and mileage readings. A few of the cars have an extension or an amend, so the Agreement tab has something to show. None of it is real. It is kept apart from the real records, and nobody sees it unless they switch it on for their own login.

### What the Test tag means
Every test record carries an amber **Test** tag: beside the name on Accounts and Contacts, beside the registration on Vehicles and in a vehicle's record, and on the top edge of a card on Lease fleet and Orders. A record with no tag is real.

### Show or hide it on your login
1. Press **Settings** at the foot of the sidebar and find the **Test data** card at the bottom.
2. Press **Show test data**. The page reloads and the test clients, people, vehicles and orders appear on Vehicles, Lease fleet, Orders, Accounts and Contacts.
3. While it is on, a line reading **Test data showing** stays at the foot of the sidebar. Press **Hide** there, or **Hide test data** on the card, to switch it off again.

The switch is yours alone: it changes nothing for anyone else.

### Add the test fleet (admins)
1. In **Settings**, on the **Test data** card, press **Add the test fleet**.
2. Read what will be added and press **Add the test fleet**. It shows on your login straight away; other people only see it if they switch it on in Settings.

It can only be added once. To start again, the test data has to be removed first.

### Remove it (Simon only)
1. In **Settings**, on the **Test data** card, press **Remove all test data**.
2. The window lists what will be taken out. Type REMOVE in the **Type REMOVE to confirm** box and press **Remove all test data**.
3. If the window says **It can't be removed yet.**, a real record is attached to test data, for example a real booking made for a test client. Each one is listed. Open it, move it to a real client, driver or vehicle, then press **Check again**.

Removal takes every test record out for everyone, including anything a colleague added to a test client, and switches test data off on every login. It cannot be undone, though the test fleet can be added again. No real record is removed or changed.

### Good to know
- With test data hidden, every screen shows exactly what it would if there were none.
- Anything you add for a test client (a person, a vehicle, an order) becomes test data too, gets the tag, and goes when the test data is removed.
- While test data is showing, a test client or driver can be picked on a real booking, movement, fine or invoice. Avoid that: such a record is real, and it holds up removal until it is moved.
- An order, quote or purchase order made for a test client takes the next real number in its run.
- Test registrations have a Q among their last three letters and test email addresses end in .example, so a test record can be told apart even without its tag.
- Before any test fleet has been added, people who are not admins do not see the **Test data** card at all.
- After someone adds, removes, shows or hides test data, other people's open screens catch up when they refresh.
- Ask in its panel, and Claude when it is connected, follow your login: they read test data only while you have it showing. Ask by voice through Siri always leaves the test clients, people, vehicles, orders, agreements and driver histories out.

## customise-look | Customise look
needs: customise
views:
about: Sidebar organiser, rearranging forms and the invoice screens, fonts, edit mode, card designers, ORBIS and badge colours. All change the look for everyone.

Customise look changes how Covase Tools looks for every login, not just yours. Press **Customise look** at the foot of the sidebar to open its panel. It only shows for admins and for logins given the **Customise look** tick in Users. These tools rely on dragging, so use a computer.

### Organise the sidebar
1. Press **Organise sidebar**.
2. Drag an item to another place or section. Drag a section by its handle (**Drag to reorder section**). Rename a section by typing over its heading.
3. Rename an item with its pencil icon (**Rename**) or by double-clicking it. Enter keeps the name, Esc leaves it, and clearing the box brings back the standard name.
4. Hide an item with its hide icon (**Hide from sidebar**); it moves to **Hidden items**. Drag it back into a section to restore it.
5. **Add section** makes a new one. An empty section shows a **delete** link and is not shown in the sidebar.
6. Press **Save sidebar**. **Reset to default** puts the standard layout and names back in the window; save to keep that.

### Fonts and text size
1. Press **Fonts & appearance**.
2. Pick a **Heading font (titles, cards, stats)**, a **Body font (everything else)** and an **Overall text size**. The **Live preview** shows the result.
3. Press **Save appearance**.

### Style one thing with edit mode
1. Press **Edit mode** in the panel, then click any piece of text.
2. A small box offers **Font**, **Size px**, **Weight**, **Italic** and **Colour**. Changes apply at once, to every element of that kind (one card title styles them all), and save by themselves. **Remove style** undoes them.
3. Press **Exit** or Esc to finish. While edit mode is on, clicks style things instead of opening them.

### Design the cards on a board
1. On Bookings press **Design cards**; on Movements or Fines & penalties press **Design card**.
2. Drag fields from **Available fields** into the **Card layout**; drop one on another to reorder, drag it back to remove it. **Add line** adds a row and **Add label** a fixed word such as From or To.
3. Click a placed field to make it bold, italic, a different size or coloured.
4. The movement designer also sets the **Calendar chip**, the short label on calendar days.
5. Press **Save layout**.

### Rearrange the boxes on a form (admins only)
An admin can change where the boxes sit on most forms. The layout is shared: once saved, everyone sees it. Only admins can do this, whatever other ticks a login has.
1. In the Customise look panel press **Form layouts: Off** so that it reads **Form layouts: On**. This switch is for your login on this computer only, and it just decides whether you see the **Edit layout** button. Layouts already saved stay in place whether it is on or off.
2. Open a form and press **Edit layout** at the top of the window.
3. Drag a box to where you want it, or use the arrow buttons on it to move it earlier or later.
4. The width button on each box says **Quarter**, **Third**, **Half**, **Two thirds** or **Full**. Press it to change how wide the box is.
5. The bent-arrow button on a box makes it start a new row. Press it again and the box follows the one before it.
6. Press **Hide** on a box nobody uses. It moves to the hidden list at the bottom, where **Show** brings it back. A hidden box keeps whatever the record already holds. Boxes the form cannot work without cannot be hidden.
7. Type in a section's name to rename it, use its arrows to move the whole section, **Remove section** to merge its boxes into the section next to it, or **+ Add section** for a new one.
8. Press **Save layout**. **Cancel** leaves the form as it was, and **Put back to standard** followed by **Save layout** returns to the original layout.

The forms that can be rearranged are the booking form, the swap vehicle window, the movement form, the fine form, the account form, the contact form, the vehicle form (each tab has its own layout, so edit the tab you are on), the lease order form, the quote form and the client policy form in Choice lists. The windows for an invoice, a supplier invoice, an onboarding case and a user cannot be rearranged yet.

Changing the layout only moves boxes. It never changes what is saved or worked out. A box that only appears in certain cases, such as one for suppliers only, shows faintly while you edit and still appears only when it applies. If a new box is added to a form later, it appears at the end of its usual section. A form nobody has rearranged looks exactly as it always did.

### Rearrange an invoice screen (admins only)
With **Form layouts: On**, the three invoice screens (the supplier invoices list, the invoices list and Ready to bill) also have an **Edit layout** button at the top. The layout is shared: once saved, everyone sees it.
1. Open the screen and press **Edit layout**. A panel opens down the right-hand side and the screen changes as you go.
2. Each line in the panel has arrow buttons to move it earlier or later, and **Hide**, which turns into **Show**.
3. **Parts of the screen** moves the big pieces, for example the summary tiles below the list. The chips and the list itself cannot be hidden.
4. **Summary tiles** sets the order of the tiles and hides ones you never look at.
5. **Filter chips** (on Ready to bill, **Tabs**) sets their order and hides ones you do not use. Press **Opens here** on the one the screen should start on.
6. Under the columns heading, set the order of the list's columns, hide columns, and pick a width for each: **Auto width**, **Narrow**, **Medium** or **Wide**. On Ready to bill the short hire days, supplementary charges and movements lists each have their own columns. The tick box column cannot be hidden.
7. Press **Save layout**. **Cancel** leaves the screen as it was, and **Put back to standard** followed by **Save layout** returns to the original.

Changing the layout never changes a figure, what a chip counts, or what an export contains. A screen nobody has rearranged looks exactly as it always did. The licence checks lists on Ready to bill and the other list screens cannot be rearranged yet.

### ORBIS colours and the alert badge colour
1. **ORBIS colours** sets the three colours (**Covase**, **ORBIS**, **Perx**) of the orbiting mark on the sign-in page, the sidebar and the browser tab.
2. **Alert badge colour** sets the colour of the unread badges in the sidebar.
3. In both, use the picker or a **Quick picks** button; **Standard** restores the usual colours; **Save for everyone** keeps the change. Closing without saving puts the old colours back.

### Good to know
- Without this permission the design buttons are hidden, and adding, moving or removing dashboard widgets is refused too.
- Renaming a sidebar item changes it in the sidebar and in the Users tick list only; the screen's own title stays the same. Names can be up to 40 characters.
- Hiding an item hides it for everyone, whatever their login allows.

## claude-connector | Connecting Orbis to Claude
needs: everyone
views:
about: How to let your own Claude account read Orbis, what Claude can and cannot see once connected, and how to disconnect it.

If you use Claude (the chat app, on a computer or a phone), you can connect it to Orbis and ask it things like what is on today, who is on hire, or to find a job by its number, registration or driver. Claude signs in as you, so it sees only what your own login can open. It can look things up. It cannot change anything.

### Connect it
1. In Claude, open the connector settings and choose to add a custom connector. Give it a name such as Orbis by Covase.
2. For the address, paste: https://nlvlyfdsvgrdlcqksafb.supabase.co/functions/v1/orbis-mcp
3. Press Connect. A page from Orbis opens. If you are not already signed in on that browser, it shows **Sign in to Orbis**: use your normal Orbis email and password.
4. The page names the assistant that is asking. Press **Allow**. Claude then says it is connected.

If the page warns that the request does not come from Claude, press **Don't allow** unless you know exactly what it is. **Use a different login** signs you out so a colleague can connect their own Claude on a shared computer.

### What Claude can read
- Today's picture: cars on hire, deliveries, collections and movements coming up, bookings not yet confirmed, replies waiting, new fines and invoices waiting.
- Bookings, movements, fines, claims, accounts, contacts, vehicles and invoices, but only the ones whose screens are ticked for your login in Users.
- Who had a car on a given day, and which cars a driver has had: leased cars from their driver history, short hires from their bookings. This needs Vehicles, Lease fleet, Fines or Claims ticked. If nothing is recorded for the day, Claude is told so and should say so.
- A lease car's agreement (funder, term, mileage, rentals, when it ends), with Vehicles or Lease fleet ticked.
- Who changed a record and when, for the kinds of record your login can open: lease vehicles with Vehicles or Lease fleet, and accounts, contacts and orders each with their own screen.
- It never sees other people's logins, WhatsApp chats or where a connected car is.

### Good things to ask
- What is happening in Orbis today?
- Find CVB-0140, or find a registration or a driver's name.
- Which invoices are overdue?
- Who had AB12 CDE on 3 November?
- When does AB12 CDE's lease end?

### When Orbis gains something new for Claude
Start a new chat in Claude to pick it up. If Claude still does not offer it, disconnect the connector and connect it again.

### Disconnect it
In Claude's connector settings, disconnect or remove the connector. Nothing in Orbis needs changing. Simon can also remove a connection for you.

### If it will not connect
Staff logins only: a client portal login is refused. If Claude says it could not finish connecting, try once more, and if it still fails tell Simon.

