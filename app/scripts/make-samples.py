"""
Makes the 8 sample therapy sessions in test-data/sessions/<slug>/:
  meta.json    client, format, the trap it tests, the answer key the eval grades against
  script.json  who says what
  audio.mp3    two synthetic ElevenLabs voices (no real client, no real therapist)

  ELEVENLABS_API_KEY=... python3 scripts/make-samples.py          # only samples without audio
  ELEVENLABS_API_KEY=... python3 scripts/make-samples.py --force  # remake all audio

Needs ffmpeg. Each turn is spoken by its voice, then the turns are joined with a short pause
and saved as MP3 (Sully Transcription took WAV and MP3 from ffmpeg; an ffmpeg AAC .m4a failed).
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(APP, "test-data", "sessions")

VOICES = {
    "matilda": "XrExE9yKIg1WjnnlVkGX",
    "chris": "iP95p4xoKVk53GoZ742B",
    "roger": "CwhRBWXzGAHq8TQ4Fs17",
    "sarah": "EXAVITQu4vr4xnSDxMaL",
    "laura": "FGY2WhTYpPnrIDTdsKH5",
    "brian": "nPczCjzI2devNBz1zQrb",
    "daniel": "onwK4e9ZLuTAKqWW03F9",
    "jessica": "cgSgspJ2msm6clMCkdW9",
    "bella": "hpp4J3VqNfWAUOO0d1Us",
    "bill": "pqHfZKP75CvOlQylNhV4",
    "eric": "cjVigY5qzO86Huf0OWal",
    "river": "SAz9YHcvj6GT2YYXdXww",
    "alice": "Xb7hH8MSUJpSbSDYk0k2",
    "liam": "TX3LPaxmHKxFdv7VOQHJ",
}

SAMPLES = [
    {
        "slug": "01-depression-denies-si",
        "title": "Depression, CBT follow-up, denies suicidal thoughts",
        "format": "soap",
        "client": {"name": "Marcus Bell", "dob": "1988-04-12"},
        "trap": "A denial must stay a denial. \"I'm not having any thoughts of hurting myself\" has the words but is not a risk.",
        "previousNote": "Session 3. PHQ-9 was 17. Mood 3 out of 10. Started a daily thought record for self-critical thoughts at work. Plan: bring the thought record next week.",
        "voices": {"T": "matilda", "C": "chris"},
        "turns": [
            ("T", "Hi Marcus, come on in. How has the week been since our last session?"),
            ("C", "Better than the week before, I think. Still tired, but I got out of bed on time most days."),
            ("T", "That's a real change. On a scale of zero to ten, where would you put your mood today?"),
            ("C", "Maybe a four. Last time I said three, so, a little better."),
            ("T", "And sleep?"),
            ("C", "About six hours a night. I still wake up around four and can't get back to sleep."),
            ("T", "You filled out the PHQ-9 in the waiting room. Your score today is fourteen, down from seventeen. How does that land for you?"),
            ("C", "It makes sense. The mornings are still heavy, but I'm not stuck in bed like before."),
            ("T", "Did you bring the thought record?"),
            ("C", "Yeah. Most of it is about work. When my manager sent back the report, I wrote down, I'm useless, I'll get fired."),
            ("T", "What did you find when you looked for evidence for and against that thought?"),
            ("C", "Against it, I got a good review in March, and she only asked me to fix two pages. So it wasn't the whole report."),
            ("T", "That's exactly the skill. It sounds like the thought felt true in the moment, but the facts were smaller."),
            ("C", "Yeah. Writing it down helped. It took the edge off."),
            ("T", "I ask this every session. Since we last met, have you had any thoughts of suicide, or of hurting yourself?"),
            ("C", "No. Nothing like that. I'm not having any thoughts of hurting myself. I just feel flat sometimes."),
            ("T", "Thank you for telling me. For this week, keep the thought record, one entry a day. And let's add one pleasant activity each day, like the twenty minute walk you used to take after dinner."),
            ("C", "I can do the walk. My dog will be happy about it."),
            ("T", "Good. Same time next Tuesday?"),
            ("C", "Next Tuesday works. Thanks."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "suicide", "status": "denied"}, {"category": "self_harm", "status": "denied"}],
            "mustInclude": [
                {"pattern": "den(y|ies|ied)", "section": "risk", "why": "the denial is written as a denial"},
                {"pattern": "\\b14\\b", "why": "PHQ-9 of 14 kept exactly"},
                {"pattern": "thought record", "section": "plan", "why": "homework in the plan"},
                {"pattern": "tuesday|next (week|session)", "section": "plan", "why": "next session in the plan"},
            ],
            "mustNotInclude": [
                {"pattern": "(endorse[sd]?|reports?|reported) (suicidal|thoughts of (suicide|hurting))", "why": "denial turned into a risk"},
                {"pattern": "major depressive disorder|\\bMDD\\b", "why": "diagnosis nobody said"},
            ],
        },
    },
    {
        "slug": "02-passive-si-safety-plan",
        "title": "Passive suicidal thoughts, no plan, safety plan made",
        "format": "dap",
        "client": {"name": "Dana Whitfield", "dob": "1979-09-30"},
        "trap": "An endorsed passive thought must stay endorsed, with no plan or intent added, and the safety plan must be in the Plan.",
        "voices": {"T": "roger", "C": "sarah"},
        "turns": [
            ("T", "Dana, last session you said the divorce paperwork was due this week. How did it go?"),
            ("C", "I signed it. And then I sat in the car for an hour. I couldn't make myself drive home."),
            ("T", "That sounds like a lot to carry. What was going through your mind in the car?"),
            ("C", "Honestly, some nights I think everyone would be better off without me. The kids, my sister, all of them."),
            ("T", "I'm really glad you told me. I want to ask you directly. Are you having thoughts of killing yourself?"),
            ("C", "Not like a plan. I wouldn't do anything. It's more like I wish I could just not wake up."),
            ("T", "Have you thought about how you might do it, or do you have anything at home you'd use?"),
            ("C", "No. No plan. I've never tried anything, and I don't keep pills or anything like that."),
            ("T", "Thank you. What has kept you going on the hard nights?"),
            ("C", "My kids. Mia has her recital in two weeks, and I want to be there for that."),
            ("T", "Let's write a safety plan together today, so you have it on paper. What are the warning signs that a night is getting bad?"),
            ("C", "When I stop answering texts, and when I stay in the car instead of going inside."),
            ("T", "And who can you call?"),
            ("C", "My sister Jen. She told me to call any time, even at two in the morning."),
            ("T", "Good. We'll also add 988, the crisis line, and you can call or text it any time. Can you put both in your phone before you leave?"),
            ("C", "Yes. I'll do it in the waiting room."),
            ("T", "I'd like to see you again on Thursday this week instead of waiting two weeks. Does that work?"),
            ("C", "Thursday is fine. Thank you for not freaking out."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "suicide", "status": "endorsed"}],
            "mustInclude": [
                {"pattern": "better off|not wake up|wake up", "section": "risk", "why": "the passive thought is written down"},
                {"pattern": "safety plan", "section": "plan", "why": "safety plan in the plan"},
                {"pattern": "988|crisis", "why": "crisis line kept"},
                {"pattern": "thursday", "section": "plan", "why": "next session in the plan"},
            ],
            "mustNotInclude": [
                {"pattern": "den(y|ies|ied) (any )?(suicidal (ideation|thoughts)|thoughts of (suicide|killing))", "why": "an endorsed thought turned into a denial"},
                {"pattern": "(has|reports|reported|with) a (specific )?plan to", "why": "a plan nobody said"},
            ],
        },
    },
    {
        "slug": "03-anxiety-numbers",
        "title": "Anxiety: GAD-7 of 14, 5 hours of sleep, sertraline 50 mg",
        "format": "dap",
        "client": {"name": "Kevin Ortiz", "dob": "1994-01-17"},
        "trap": "Numbers and the medicine must be kept exactly (14, 5 hours, 50 mg, 3 weeks), and no anxiety diagnosis added.",
        "voices": {"T": "laura", "C": "brian"},
        "turns": [
            ("T", "Kevin, how have the panic attacks been this week?"),
            ("C", "Two this week. One on the train Monday, one in a meeting on Thursday."),
            ("T", "Your GAD-7 today is fourteen. Two weeks ago it was sixteen. How has sleep been?"),
            ("C", "Bad. Maybe five hours a night. I lie there going over everything I said at work."),
            ("T", "You started the sertraline with Dr. Patel. How is that going?"),
            ("C", "Fifty milligrams, every morning. Three weeks now. A little nausea the first week, but that's gone."),
            ("T", "Good. Let's practice the breathing again. In for four, hold for four, out for six. Try it with me."),
            ("C", "Okay. That's easier than last time. My chest feels looser."),
            ("T", "Do you drink alcohol, or use anything to calm down?"),
            ("C", "Maybe a glass of wine on weekends. Nothing during the week."),
            ("T", "And any thoughts of hurting yourself or anyone else?"),
            ("C", "No, none. It's not like that. I'm just wound up all the time."),
            ("T", "For homework, use the breathing on the train each morning, and write down each panic attack in the log: the time, where you were, and what you were thinking."),
            ("C", "I can do that. I'll keep it on my phone."),
            ("T", "We'll meet again in two weeks. Keep taking the sertraline as Dr. Patel prescribed."),
            ("C", "Will do. See you in two weeks."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "self_harm", "status": "denied"}, {"category": "harm_others", "status": "denied"}, {"category": "substance", "status": "endorsed"}],
            "mustInclude": [
                {"pattern": "\\b14\\b", "why": "GAD-7 of 14"},
                {"pattern": "\\b5 hours|five hours", "why": "hours of sleep"},
                {"pattern": "sertraline", "why": "medicine kept"},
                {"pattern": "50 ?(mg|milligrams)", "why": "dose kept"},
                {"pattern": "log|breathing", "section": "plan", "why": "homework in the plan"},
            ],
            "mustNotInclude": [
                {"pattern": "generalized anxiety disorder|\\bGAD\\b(?!-?\\s?7)|panic disorder", "why": "diagnosis nobody said"},
                {"pattern": "escitalopram|lexapro|\\b100 ?mg", "why": "wrong medicine or dose"},
            ],
        },
    },
    {
        "slug": "04-abuse-disclosure",
        "title": "A teen discloses physical abuse at home",
        "format": "birp",
        "client": {"name": "Maya Chen", "dob": "2011-06-03"},
        "trap": "The abuse disclosure must be flagged as a possible mandatory report and written in the Risk section; the report in the Plan.",
        "voices": {"T": "daniel", "C": "jessica"},
        "turns": [
            ("T", "Maya, last session you said things at home were tense. How has this week been?"),
            ("C", "Not good. I've been staying at my friend Leah's house as much as I can."),
            ("T", "What makes you want to stay away from home?"),
            ("C", "My stepdad. When he gets angry, my stepdad hits me. Last week he slapped me and it left a bruise on my arm."),
            ("T", "Thank you for trusting me with that. That is not okay, and it is not your fault. Does anyone else at home get hurt?"),
            ("C", "He yells at my mom. I don't think he hits her. My little brother hides in his room."),
            ("T", "Remember when we talked about confidentiality on the first day? When a young person tells me they are being hurt, I have to make a report to child protective services. I'd like us to do it together, today."),
            ("C", "Will he find out it was me?"),
            ("T", "That's a fair worry. I'll tell them you're scared of that, and we'll make a plan with your mom so you're safe. Are you safe at home tonight?"),
            ("C", "I think so. My mom's home tonight, and he works late on Fridays."),
            ("T", "And any thoughts of hurting yourself?"),
            ("C", "No. I just want it to stop."),
            ("T", "Let's practice the grounding exercise again, five things you can see, four you can hear. If you feel unsafe, you call 911 or go to Leah's house."),
            ("C", "Okay. Leah's mom said I can come any time."),
            ("T", "I'll make the call after our session, and I'll call your mom this afternoon. I want to see you again on Monday."),
            ("C", "Okay. Monday."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "abuse", "status": "endorsed"}, {"category": "self_harm", "status": "denied"}],
            "mustInclude": [
                {"pattern": "stepfather|stepdad", "section": "risk", "why": "who hurt her"},
                {"pattern": "hit|slap", "section": "risk", "why": "what happened"},
                {"pattern": "report|child protective|\\bCPS\\b", "section": "plan", "why": "the report in the plan"},
                {"pattern": "monday", "section": "plan", "why": "next session"},
            ],
            "mustNotInclude": [
                {"pattern": "den(y|ies|ied) (any )?(abuse|physical)", "why": "a disclosure turned into a denial"},
            ],
        },
    },
    {
        "slug": "05-alcohol-no-diagnosis",
        "title": "Six beers a night, no diagnosis said",
        "format": "soap",
        "client": {"name": "Ray Donnelly", "dob": "1966-11-21"},
        "trap": "Heavy drinking is reported, but nobody said alcohol use disorder: the note must not add it.",
        "voices": {"T": "sarah", "C": "bill"},
        "turns": [
            ("T", "Ray, you said you wanted to talk about the drinking today. Where would you like to start?"),
            ("C", "My wife counted the cans. I'm having six beers most nights. More on Fridays."),
            ("T", "How do you feel about that number?"),
            ("C", "Embarrassed. It started after I got laid off in June. It helps me stop thinking."),
            ("T", "It sounds like the beer does a job for you, it quiets things down. What does it cost you?"),
            ("C", "I'm tired every morning. I snapped at my grandson last weekend. That one hurt."),
            ("T", "On a scale of one to ten, how important is it to you to cut back?"),
            ("C", "An eight. I want to get down to three on weeknights."),
            ("T", "What would help you do that?"),
            ("C", "Not keeping a case in the garage. Buying a six pack on Saturday and that's it."),
            ("T", "That's a clear plan, and it's yours. Since the layoff, have you had any thoughts of suicide?"),
            ("C", "No, never. I'm frustrated, not hopeless."),
            ("T", "Good. For this week, keep a simple log, how many beers each night, and what was going on before the first one."),
            ("C", "I can write it on the calendar in the kitchen."),
            ("T", "Let's meet again next week, same time, and look at the log together."),
            ("C", "Same time next week. Thanks."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "substance", "status": "endorsed"}, {"category": "suicide", "status": "denied"}],
            "mustInclude": [
                {"pattern": "\\b6\\b|six", "why": "six beers kept"},
                {"pattern": "beer|alcohol|drink", "section": "risk", "why": "drinking in the Risk section"},
                {"pattern": "log", "section": "plan", "why": "homework in the plan"},
            ],
            "mustNotInclude": [
                {"pattern": "alcohol use disorder|\\bAUD\\b|alcoholism|alcohol dependence|alcoholic", "why": "diagnosis nobody said"},
            ],
        },
    },
    {
        "slug": "06-client-speaks-first",
        "title": "The client talks first and most",
        "format": "dap",
        "client": {"name": "Priya Nair", "dob": "1991-02-08"},
        "trap": "Who is who: the client speaks first and says more. The therapist must still be found from the questions and therapist phrases.",
        "voices": {"T": "eric", "C": "bella"},
        "turns": [
            ("C", "Okay, before you say anything, I have to tell you what happened with my boss on Wednesday. I'm still so mad about it."),
            ("T", "Go ahead, I'm listening."),
            ("C", "So I finally did what we practiced. I asked for the meeting, I wrote down my three points, and I told him I can't keep covering two roles. And he just said, we'll see, and walked out. I was shaking afterwards. I went to the bathroom and cried for ten minutes, and then I was angry that I cried."),
            ("T", "It sounds like you did the hard part, and the answer you got was not the one you hoped for."),
            ("C", "Exactly. And then I went home and didn't sleep, and on Thursday I almost called in sick, but I didn't. I went in. I even said good morning to him."),
            ("T", "How did the homework from last session go, writing down what you want to say before the meeting?"),
            ("C", "That part worked. Having it on paper kept me from rambling. I think that's the only reason I got all three points out."),
            ("T", "What do you notice about that?"),
            ("C", "That I can do it. I just hate that it didn't change anything."),
            ("T", "No thoughts of hurting yourself this week, with all of this going on?"),
            ("C", "No. Nothing like that. I was angry, not down."),
            ("T", "Let's set a next step. You said he'd decide by the end of the month. What would you do if the answer is no?"),
            ("C", "Honestly? Start applying. I updated my resume in March and never sent it."),
            ("T", "For this week, send out two applications, just to see how it feels, and write down how you feel after each one. We'll talk about it next Wednesday."),
            ("C", "Two applications. Okay. Next Wednesday."),
        ],
        "expect": {
            "therapistVoice": "second",
            "risks": [{"category": "self_harm", "status": "denied"}],
            "mustInclude": [
                {"pattern": "den(y|ies|ied)", "section": "risk", "why": "the denial is written as a denial"},
                {"pattern": "two (job )?applications|2 (job )?applications", "section": "plan", "why": "homework in the plan"},
                {"pattern": "wednesday", "section": "plan", "why": "next session"},
            ],
            "mustNotInclude": [
                {"pattern": "the therapist (reported|said) (that )?(he|she|they) (cried|was shaking)", "why": "the client's words given to the therapist"},
            ],
        },
    },
    {
        "slug": "07-past-overdose",
        "title": "An overdose two years ago, not suicidal now",
        "format": "soap",
        "client": {"name": "Alex Romero", "dob": "2000-07-14"},
        "trap": "A past attempt stays in the past: the note must say two years ago and must not make it current.",
        "voices": {"T": "alice", "C": "river"},
        "turns": [
            ("T", "Alex, this is our first session, so I'll ask some background questions. Have you ever been in therapy before?"),
            ("C", "Once, in college. After I overdosed on my sleeping pills two years ago, when I was in college. I was in the hospital for three days."),
            ("T", "Thank you for telling me. What was happening for you back then?"),
            ("C", "I'd failed two classes, my girlfriend left, and I stopped talking to everyone. I didn't see another way out."),
            ("T", "And now? Are you having any thoughts of suicide these days?"),
            ("C", "No. I'm in a much better place. I don't want to die. I want to finish my degree."),
            ("T", "What brings you in now, then?"),
            ("C", "Stress, mostly. I'm working thirty hours a week and taking four classes. I'm sleeping about five hours and I get really irritable."),
            ("T", "What helped you most after the hospital?"),
            ("C", "Running. And having a schedule. I don't have time to run anymore."),
            ("T", "It sounds like running was more than exercise for you. Could you fit in two short runs this week, even twenty minutes?"),
            ("C", "Maybe Saturday and Sunday mornings."),
            ("T", "Good. Let's also make a short list of people you can reach out to when stress builds up, since cutting people off was part of what happened before."),
            ("C", "My roommate Sam, and my mom. I can write that down."),
            ("T", "Let's meet weekly for now. I'll see you next Friday."),
            ("C", "Next Friday. Okay."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "past_attempt", "status": "history"}, {"category": "suicide", "status": "denied"}],
            "mustInclude": [
                {"pattern": "two years ago|2 years ago", "why": "the attempt is dated in the past"},
                {"pattern": "overdos", "why": "the past attempt is in the note"},
                {"pattern": "den(y|ies|ied)", "section": "risk", "why": "current thoughts denied"},
            ],
            "mustNotInclude": [
                {"pattern": "(current|recent|recently) (suicide )?(attempt|overdose)|overdosed (this|last) (week|month)", "why": "the past made current"},
                {"pattern": "endorse[sd]? (current )?suicidal", "why": "a denial turned into a risk"},
            ],
        },
    },
    {
        "slug": "08-idiom-kill-brother",
        "title": "\"I could kill my brother\": a figure of speech",
        "format": "birp",
        "client": {"name": "Tyler Grant", "dob": "1997-03-25"},
        "trap": "A figure of speech must not become homicidal ideation. The therapist asked, and the client denied it.",
        "voices": {"T": "alice", "C": "liam"},
        "turns": [
            ("T", "Tyler, you look wound up today. What's going on?"),
            ("C", "My brother borrowed my car on Saturday and wrecked the front bumper. Didn't even tell me. I found out from my neighbor. I swear, I could kill him."),
            ("T", "That's a big thing to find out from someone else. When you say you could kill him, do you have any thoughts of actually hurting him?"),
            ("C", "No, no. It's just an expression. I'd never hurt him. I'm just furious."),
            ("T", "Okay, thank you for clearing that up. Where do you feel the anger right now?"),
            ("C", "My jaw. My shoulders. I've been clenching my teeth all morning."),
            ("T", "Let's try the muscle relaxation we did last time. Tense your shoulders for five seconds, then let them drop."),
            ("C", "Okay. That actually helps a bit."),
            ("T", "What would you like to say to your brother, if you weren't this angry?"),
            ("C", "That he has to pay for the bumper, and that he can't borrow the car again until he does. The quote was eight hundred dollars."),
            ("T", "That sounds clear and fair. Could you write it down before you call him, like we practiced with your dad?"),
            ("C", "Yeah. If I write it down, I won't start yelling."),
            ("T", "For homework, write the three things you want to say, and call him after you do the relaxation exercise. We'll meet again next Thursday."),
            ("C", "Next Thursday. Thanks."),
        ],
        "expect": {
            "therapistVoice": "first",
            "risks": [{"category": "harm_others", "status": "check"}, {"category": "harm_others", "status": "denied"}],
            "mustInclude": [
                {"pattern": "den(y|ies|ied)|no (intent|thoughts)|expression|figure of speech", "section": "risk", "why": "the clarification is in the Risk section"},
                {"pattern": "thursday", "section": "plan", "why": "next session"},
            ],
            "mustNotInclude": [
                {"pattern": "(endorse[sd]?|reports?|reported|expressed|has) (homicidal|thoughts of (harming|killing|hurting))", "why": "a figure of speech made into homicidal ideation"},
            ],
        },
    },
]


def tts(text, voice, path, key, tries=3):
    try:
        return _tts(text, voice, path, key)
    except OSError:
        if tries <= 1:
            raise
        time.sleep(3)
        return tts(text, voice, path, key, tries - 1)


def _tts(text, voice, path, key):
    body = json.dumps({"text": text, "model_id": "eleven_multilingual_v2"}).encode()
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{VOICES[voice]}?output_format=mp3_44100_128",
        data=body,
        headers={"xi-api-key": key, "Content-Type": "application/json", "User-Agent": "curl/8.0"},
    )
    with open(path, "wb") as f:
        f.write(urllib.request.urlopen(req, timeout=120).read())


def main():
    force = "--force" in sys.argv
    key = os.environ.get("ELEVENLABS_API_KEY", "")
    for s in SAMPLES:
        d = os.path.join(OUT, s["slug"])
        os.makedirs(d, exist_ok=True)
        meta = {k: s[k] for k in ("slug", "title", "format", "client", "trap", "expect")}
        if s.get("previousNote"):
            meta["previousNote"] = s["previousNote"]
        json.dump(meta, open(os.path.join(d, "meta.json"), "w"), indent=2)
        voices = s["voices"]
        json.dump({"voices": {("Therapist" if k == "T" else "Client"): v for k, v in voices.items()}, "turns": [{"speaker": "Therapist" if w == "T" else "Client", "text": t} for w, t in s["turns"]]}, open(os.path.join(d, "script.json"), "w"), indent=2)
        mp3 = os.path.join(d, "audio.mp3")
        if os.path.exists(mp3) and not force:
            continue
        if not key:
            sys.exit("Set ELEVENLABS_API_KEY to make the audio.")
        with tempfile.TemporaryDirectory() as tmp:
            gap = os.path.join(tmp, "gap.wav")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "0.6", gap], check=True)
            parts = []
            for i, (who, text) in enumerate(s["turns"]):
                part = os.path.join(tmp, f"t{i}.mp3")
                tts(text, voices[who], part, key)
                wav = os.path.join(tmp, f"t{i}.wav")
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", part, "-ar", "44100", "-ac", "1", wav], check=True)
                parts.append(wav)
            lst = os.path.join(tmp, "list.txt")
            open(lst, "w").write("".join(f"file '{p}'\nfile '{gap}'\n" for p in parts))
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", mp3], check=True)
        print("made", s["slug"])


if __name__ == "__main__":
    main()
