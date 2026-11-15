/* ================= CONFIG ================= */
const CONFIG = {
  name: "NAME",
  date: "Sep 26, 2026",
  quotes: [
    "Another year older.|Another year wiser.",
    "Time moves faster than you think.",
    "Make a wish.",
    "Some wishes come true.",
    "Some come with a little scare."
  ],
  finalText: "Happy Birthday, {name}.\nYou just got pranked.\nNow press the button.",
  // Media: "" = use the default file in /assets. Or give a file path / URL.
  laugh: "",        // cat laugh mp3
  scareAudio: "",   // jump-scare sound mp3
  cat: "",          // cat image (png/webp, transparent)
  scareVideo: "",   // jump-scare video (mp4)
  scareImage: "",   // jump-scare still (poster / fallback)
  flowerColor: [232, 130, 150],   // [r,g,b] outer petal color (peony pink) - change to match something they love
  note: "made this for you.\n- {from}",   // handwritten note under the flower
  from: "ME",                               // your name for the note
  secret: "you found the secret.\nthank you for being you.",  // tap the flower 3 times
  timeScale: 1      // 1 = normal. Lower = faster (testing)
};
