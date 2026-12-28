# CGL Stacks

To use a phone alongside the computer, choose the stack, click **Scan with phone**
and point the phone camera at the QR code. Sign in, check the session name and
stack number, then tap **Start camera**. Scan the printed SERIAL line. Both
devices show the saved cards. Select a different stack on the phone if you
move to a new pile.

Open CGL Stacks in the Invsto menu. All active employees can open a session, including through its URL after sign-in. A session is a set of numbered physical piles for one sale or sorting area.

1. Choose New session. Name it and set a limit of 1 to 500 cards per pile.
2. Tap Start camera in a secure browser, allow camera access and line up the printed SERIAL label and the whole value in the guide. The first scan downloads the English reader. The camera stays on until stopped, interrupted, or you leave the page.
3. Wait for Saved and compare the value with the print. Put that certificate on top of the selected pile. Position 1 is the top. Move to the next card. When full, tap Start stack and begin a fresh pile.
4. Use the serial or a partial serial to search the selected session. Count down from the top. Check the certificate, take it out, then confirm the pull. Only cards below it in the same stack move up.
5. Use Undo for the most recent scan, pull, or rebuild on a stack. For a mixed-up pile, choose Rebuild stack. Scan onto a fresh pile, review and replace it, or cancel to keep the original. The replacement draft survives a refresh. For a full restart, close the session and make a new one.

A short rising beep confirms Invsto saved a card. Two lower beeps mean you need to check the screen. Keep the card in hand until you see the result. The scanner alerts you once if it sees certificate text but cannot resolve the serial after several attempts. The speaker button next to Photo turns sounds on or off for this browser. Phone volume and browser audio settings apply.

For a serial printed in groups, keep the full line inside the guide, including any letters at the end. Invsto checks an isolated initial or an unclear group up close. It removes spaces when saving, so you can search for `2610 Q58 AB RT` or `2610Q58ABRT` to find the same card.

If the number starts on the next line, center both the SERIAL label and the number in the guide. Invsto checks the value separately when punctuation makes it hard to read. For manual entry, leave out the colon.

If “Natural Diamonds” overlaps the serial, hold the card level with both MODEL and SERIAL in view. Invsto uses the MODEL row to line up a second read of the serial. Check the full number before adding it if the camera pauses.

To switch from 10 to 5 during a sale, tap **Change limit** under the session name, enter **5** and tap **Save limit**. This changes the limit for everyone in this session. Piles and rebuild drafts retain every card in order. A pile of seven shows 7 / 5 and is full. Start a fresh pile for a new serial, or keep pulling cards. Once there are fewer than five, you can add new serials to that pile again.

## Repeated serials

Scan or enter the serial, even if the pile is full. For two identical serials in a row you can tap **Another copy** beneath the camera. A full serial search also offers **Add another copy**. Check the serial against both physical certificates.

If Invsto shows Stack 3 · Position 3, find the third card counting from the top of stack 3. Slide the new certificate immediately above it, then tap **I placed the copy**. The copy takes position 3 and the previous card moves to position 4. Cards below move down one. A full stack may now show 6 / 5. Continue scanning in the stack you had selected. If it was an accidental rescan, tap **Skip**.

Copies stay together, with the newest on top of the group. Search lists each physical position. Pull removes just the selected copy. Use **Undo copy** on the receiving stack to reverse its latest insertion. During a rebuild, add copies to the replacement pile after scanning the first matching card there.

Two matching high-confidence reads can add automatically. If the camera sees print just past the end of a serial, it reads that line again. When it pauses, check the entire serial, including the last digit, and correct the Watch serial field before adding the card. A single close-up always needs confirmation. Avoid glare, keep the whole identifier visible and check similar letters and digits. Photo and manual entry are available when the camera is blocked. Only the normalized serial is sent with a scan. Camera frames and selected photos stay on the device.

Use separate piles if scanning simultaneously. Latest positions are checked on the server. If someone changed your pile, recheck its physical order before continuing. The Live indicator tracks the Realtime channel. Periodic refresh also checks for missed changes. If disconnected, stop moving cards and confirm the saved positions after reconnecting.

## Local checks

Install the project dependencies and Playwright browsers. Run `node --test tests/cgl-serial.test.mjs tests/cgl-stacks-database.test.mjs tests/cgl-stacks-browser.test.mjs`. Tests use PGlite, two simulated employee accounts, local files, and simulated notifications. Chromium uses a canvas video source. Set `INVSTO_ITEM_BROWSER=webkit` for WebKit. Set `CGL_TEST_PHOTO` and `CGL_TEST_SERIAL` to exercise a local portrait close-up. To align the simulated camera guide with the serial, set `CGL_TEST_CENTER` to its vertical position in the 960 × 1280 frame (default 640). Keep real photos and identifiers outside the repository.
