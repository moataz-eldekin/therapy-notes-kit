import { connection } from "next/server";
import { NewSession } from "@/components/session/NewSession";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { getTemplates } from "@/lib/rules";
import { listSamples } from "@/lib/samples";

export default async function NewSessionPage() {
  await connection();
  await requirePageUser("provider");
  const samples = await listSamples();
  return (
    <div className="flex flex-col">
      <section className="mx-auto w-full max-w-[1200px] px-6 pt-10 pb-8">
        <PageHeading before="New" highlight="session">
          Record the session here, upload the recording, or use a sample. The recording goes to Sully Transcription from this server; your API key never leaves it.
        </PageHeading>
      </section>
      <section className="bg-cream">
        <div className="mx-auto w-full max-w-[1200px] px-6 py-10">
          <NewSession
            formats={getTemplates().formats}
            samples={samples.map(({ slug, title, format, client, trap, previousNote, hasAudio, hasTranscript, seconds }) => ({ slug, title, format, client, trap, previousNote, hasAudio, hasTranscript, seconds }))}
            demo={isDemoMode()}
          />
        </div>
      </section>
    </div>
  );
}
