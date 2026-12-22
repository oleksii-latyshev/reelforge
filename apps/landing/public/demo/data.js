// Four real runs: scripts, step times and peak memory as Reelforge recorded them.
const REELS = [
 {
  "id": "octopus",
  "topic": "Why octopuses have three hearts",
  "length": 39.6,
  "total": 620.3,
  "scenes": [
   {
    "text": "Have you ever wondered why octopuses have three hearts? They’re not just for show, they have a purpose.",
    "seconds": 6.03
   },
   {
    "text": "Two hearts pump blood to the gills, while the third pumps it to the rest of the body, keeping it alive.",
    "seconds": 6.13
   },
   {
    "text": "This unique system helps them survive in deep, cold waters where oxygen is scarce and movement is needed.",
    "seconds": 7.17
   },
   {
    "text": "The third heart also helps them escape from predators by quickly moving blood to vital organs.",
    "seconds": 6.1
   },
   {
    "text": "When they’re in danger, the third heart helps them survive by keeping their body alive even if they’re injured.",
    "seconds": 6.6
   },
   {
    "text": "So next time you see an octopus, remember it’s not just a clever creature—it’s an amazing survivor with three hearts.",
    "seconds": 7.6
   }
  ],
  "steps": [
   {
    "id": "script",
    "name": "Script",
    "model": "Qwen3 8B",
    "doing": "Writing the script",
    "seconds": 28.6,
    "peak": 5.55
   },
   {
    "id": "keyframes",
    "name": "Keyframes",
    "model": "FLUX.1 schnell",
    "doing": "Drawing the pictures",
    "seconds": 488.8,
    "peak": 10.71
   },
   {
    "id": "depth",
    "name": "Depth",
    "model": "Depth Anything V2",
    "doing": "Measuring depth",
    "seconds": 15.0,
    "peak": 1.62
   },
   {
    "id": "voice",
    "name": "Voice",
    "model": "Kokoro",
    "doing": "Recording the voice",
    "seconds": 14.3,
    "peak": 3.9
   },
   {
    "id": "subtitles",
    "name": "Captions",
    "model": "Whisper",
    "doing": "Timing the captions",
    "seconds": 15.2,
    "peak": 3.15
   },
   {
    "id": "motion",
    "name": "Motion",
    "model": "Depth parallax",
    "doing": "Moving the camera",
    "seconds": 43.7,
    "peak": 1.34
   },
   {
    "id": "assemble",
    "name": "Final video",
    "model": "ffmpeg",
    "doing": "Joining the video",
    "seconds": 14.7,
    "peak": 0.63
   }
  ]
 },
 {
  "id": "honey",
  "topic": "Why honey never spoils",
  "length": 42.0,
  "total": 644.5,
  "scenes": [
   {
    "text": "Honey is nature's perfect preservative. It’s been keeping for thousands of years, just waiting to be enjoyed.",
    "seconds": 6.97
   },
   {
    "text": "Honey’s unique mix of sugars and acids creates a hostile environment for bacteria and mold.",
    "seconds": 6.3
   },
   {
    "text": "Bees add enzymes and water to honey, which helps it stay stable and safe over time, even in hot climates.",
    "seconds": 7.27
   },
   {
    "text": "The low moisture content and high sugar concentration in honey prevent spoilage, making it safe to eat for centuries.",
    "seconds": 7.9
   },
   {
    "text": "Honey is so stable that ancient honey found in tombs is still edible today, thanks to its natural properties.",
    "seconds": 7.2
   },
   {
    "text": "That’s why honey never spoils. It’s nature’s way of preserving sweetness for generations to come.",
    "seconds": 6.4
   }
  ],
  "steps": [
   {
    "id": "script",
    "name": "Script",
    "model": "Qwen3 8B",
    "doing": "Writing the script",
    "seconds": 27.4,
    "peak": 5.63
   },
   {
    "id": "keyframes",
    "name": "Keyframes",
    "model": "FLUX.1 schnell",
    "doing": "Drawing the pictures",
    "seconds": 524.6,
    "peak": 10.66
   },
   {
    "id": "depth",
    "name": "Depth",
    "model": "Depth Anything V2",
    "doing": "Measuring depth",
    "seconds": 9.3,
    "peak": 1.62
   },
   {
    "id": "voice",
    "name": "Voice",
    "model": "Kokoro",
    "doing": "Recording the voice",
    "seconds": 6.2,
    "peak": 3.9
   },
   {
    "id": "subtitles",
    "name": "Captions",
    "model": "Whisper",
    "doing": "Timing the captions",
    "seconds": 14.8,
    "peak": 3.12
   },
   {
    "id": "motion",
    "name": "Motion",
    "model": "Depth parallax",
    "doing": "Moving the camera",
    "seconds": 46.6,
    "peak": 1.37
   },
   {
    "id": "assemble",
    "name": "Final video",
    "model": "ffmpeg",
    "doing": "Joining the video",
    "seconds": 15.6,
    "peak": 0.63
   }
  ]
 },
 {
  "id": "lightning",
  "topic": "How lightning forms inside a storm cloud",
  "length": 37.9,
  "total": 613.2,
  "scenes": [
   {
    "text": "Inside a storm cloud, charged particles start to clash, creating a powerful electric current.",
    "seconds": 6.4
   },
   {
    "text": "Positive charges rise at the top, while negative charges gather at the bottom, building tension.",
    "seconds": 6.2
   },
   {
    "text": "When the charge difference becomes too strong, a path of ionized air forms between the cloud and the ground.",
    "seconds": 6.7
   },
   {
    "text": "The air heats up, causing a sudden expansion that creates a thunderclap, shaking the sky and earth.",
    "seconds": 6.23
   },
   {
    "text": "This cycle repeats, creating the dramatic and powerful display we call lightning and thunder.",
    "seconds": 6.1
   },
   {
    "text": "Understanding how lightning forms helps us prepare for the dangers of severe weather and storms.",
    "seconds": 6.3
   }
  ],
  "steps": [
   {
    "id": "script",
    "name": "Script",
    "model": "Qwen3 8B",
    "doing": "Writing the script",
    "seconds": 26.4,
    "peak": 5.58
   },
   {
    "id": "keyframes",
    "name": "Keyframes",
    "model": "FLUX.1 schnell",
    "doing": "Drawing the pictures",
    "seconds": 501.8,
    "peak": 10.65
   },
   {
    "id": "depth",
    "name": "Depth",
    "model": "Depth Anything V2",
    "doing": "Measuring depth",
    "seconds": 9.3,
    "peak": 1.62
   },
   {
    "id": "voice",
    "name": "Voice",
    "model": "Kokoro",
    "doing": "Recording the voice",
    "seconds": 5.9,
    "peak": 3.69
   },
   {
    "id": "subtitles",
    "name": "Captions",
    "model": "Whisper",
    "doing": "Timing the captions",
    "seconds": 15.2,
    "peak": 3.11
   },
   {
    "id": "motion",
    "name": "Motion",
    "model": "Depth parallax",
    "doing": "Moving the camera",
    "seconds": 41.9,
    "peak": 1.34
   },
   {
    "id": "assemble",
    "name": "Final video",
    "model": "ffmpeg",
    "doing": "Joining the video",
    "seconds": 12.7,
    "peak": 0.63
   }
  ]
 },
 {
  "id": "tardigrade",
  "topic": "How tardigrades survive in space",
  "length": 46.7,
  "total": 554.4,
  "scenes": [
   {
    "text": "Tardigrades are microscopic animals that can survive extreme conditions, including the vacuum of space.",
    "seconds": 7.27
   },
   {
    "text": "They enter a state called cryptobiosis, where their metabolism nearly stops to endure harsh environments.",
    "seconds": 6.87
   },
   {
    "text": "Their bodies produce a unique sugar called trehalose, which protects their cells from damage.",
    "seconds": 5.73
   },
   {
    "text": "They can survive temperatures from near absolute zero to over 150 degrees Celsius without harm.",
    "seconds": 7.03
   },
   {
    "text": "Tardigrades can even survive radiation levels that would kill most other life forms on Earth.",
    "seconds": 6.03
   },
   {
    "text": "When conditions improve, they simply rehydrate and resume normal activities, like eating and moving.",
    "seconds": 6.73
   },
   {
    "text": "These tiny creatures have proven that life can persist in the most extreme and unexpected places in the universe.",
    "seconds": 7.0
   }
  ],
  "steps": [
   {
    "id": "script",
    "name": "Script",
    "model": "Qwen3 8B",
    "doing": "Writing the script",
    "seconds": 28.1,
    "peak": 5.52
   },
   {
    "id": "keyframes",
    "name": "Keyframes",
    "model": "FLUX.1 schnell",
    "doing": "Drawing the pictures",
    "seconds": 437.0,
    "peak": 10.6
   },
   {
    "id": "depth",
    "name": "Depth",
    "model": "Depth Anything V2",
    "doing": "Measuring depth",
    "seconds": 8.6,
    "peak": 1.62
   },
   {
    "id": "voice",
    "name": "Voice",
    "model": "Kokoro",
    "doing": "Recording the voice",
    "seconds": 5.6,
    "peak": 3.81
   },
   {
    "id": "subtitles",
    "name": "Captions",
    "model": "Whisper",
    "doing": "Timing the captions",
    "seconds": 13.7,
    "peak": 3.11
   },
   {
    "id": "motion",
    "name": "Motion",
    "model": "Depth parallax",
    "doing": "Moving the camera",
    "seconds": 46.4,
    "peak": 1.4
   },
   {
    "id": "assemble",
    "name": "Final video",
    "model": "ffmpeg",
    "doing": "Joining the video",
    "seconds": 15.0,
    "peak": 0.63
   }
  ]
 }
];
