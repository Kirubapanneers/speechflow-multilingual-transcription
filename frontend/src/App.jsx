
import { useRef, useState } from "react";
import TranscriptionHistory from "./components/TranscriptionHistory";

const API_URL = import.meta.env.VITE_API_URL;
const WS_URL = import.meta.env.VITE_WS_URL;

function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [interimText, setInterimText] = useState("");
  const [finalText, setFinalText] = useState("");
  const [error, setError] = useState("");
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  // References for WebSocket and audio resources
  const socketRef = useRef(null);
  const audioContextRef = useRef(null);
  const microphoneRef = useRef(null);
  const processorRef = useRef(null);

  // References for collecting and saving transcription
  const transcriptSegmentsRef = useRef([]);
  const savedRef = useRef(false);

  // Save the complete transcription to the backend
  async function saveTranscription(text) {
    try {
      const response = await fetch(
        `${API_URL}/api/transcriptions/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            text: text,
            language: null,
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to save transcription");
      }

      const savedRecord = await response.json();

      console.log("Transcription saved:", savedRecord);

      // Refresh the history after successful saving
      setHistoryRefreshKey((previous) => previous + 1);
    } catch (err) {
      console.error("Save error:", err);
      setError("Transcription received, but saving failed.");
    }
  }

  // Stop microphone and release audio resources
  function cleanupAudio() {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }

    if (microphoneRef.current) {
      microphoneRef.current
        .getTracks()
        .forEach((track) => track.stop());

      microphoneRef.current = null;
    }

    if (
      audioContextRef.current &&
      audioContextRef.current.state !== "closed"
    ) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
  }

  // Start microphone recording
  async function startRecording() {
    try {
      setError("");
      setInterimText("");
      setFinalText("");

      // Reset the transcript for the new recording
      transcriptSegmentsRef.current = [];
      savedRef.current = false;

      setStatus("Requesting microphone access...");

      // Request access to the microphone
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      microphoneRef.current = stream;

      // Create audio context at 16 kHz
      const audioContext = new AudioContext({
        sampleRate: 16000,
      });

      audioContextRef.current = audioContext;

      // Load our custom PCM audio processor
      await audioContext.audioWorklet.addModule(
        "/pcm-processor.js"
      );

      // Connect microphone to audio processor
      const microphone =
        audioContext.createMediaStreamSource(stream);

      const processor = new AudioWorkletNode(
        audioContext,
        "pcm-processor"
      );

      processorRef.current = processor;

      // Connect to FastAPI WebSocket
      const socket = new WebSocket(WS_URL);

      socketRef.current = socket;
      socket.binaryType = "arraybuffer";

      // Handle messages received from the backend
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data);

        // Display continuously updated transcription
        if (message.type === "interim") {
          setInterimText(message.text);
        }

        // Store finalized transcription segments
        if (message.type === "final") {
          transcriptSegmentsRef.current.push(message.text);

          setFinalText((previous) =>
            previous
              ? `${previous} ${message.text}`
              : message.text
          );

          // Clear the temporary transcription
          setInterimText("");
        }

        // Handle recording completion
        if (message.type === "status") {
          setStatus(message.status);

          if (message.status === "completed") {
            setIsRecording(false);
            cleanupAudio();

            // Combine all finalized segments into one transcript
            const completeTranscript =
              transcriptSegmentsRef.current
                .join(" ")
                .trim();

            // Save only once per recording
            if (
              completeTranscript &&
              !savedRef.current
            ) {
              savedRef.current = true;

              saveTranscription(completeTranscript);
            }
          }

          // Handle recordings without transcription
          if (
            message.status === "no_final_transcription"
          ) {
            setIsRecording(false);
            cleanupAudio();
          }
        }
      };

      // Handle WebSocket connection errors
      socket.onerror = () => {
        setError("WebSocket connection failed.");
        setStatus("Connection error");
        setIsRecording(false);
        cleanupAudio();
      };

      // Handle WebSocket disconnection
      socket.onclose = () => {
        setIsRecording(false);
      };

      // Start sending audio when WebSocket is connected
      socket.onopen = () => {
        setIsRecording(true);
        setStatus("Recording...");

        // Receive PCM audio chunks from the processor
        processor.port.onmessage = (event) => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(event.data);
          }
        };

        // Connect microphone to processor
        microphone.connect(processor);

        // Keep audio processing active without playing audio
        const silentOutput = audioContext.createGain();

        silentOutput.gain.value = 0;

        processor.connect(silentOutput);
        silentOutput.connect(audioContext.destination);
      };
    } catch (err) {
      console.error("Recording error:", err);

      setError(
        err.message || "Unable to start recording."
      );

      setStatus("Error");
      setIsRecording(false);

      cleanupAudio();
    }
  }

  // Stop sending microphone audio
  function stopRecording() {
    const socket = socketRef.current;

    if (socket && socket.readyState === WebSocket.OPEN) {
      setStatus("Processing final transcription...");

      // Tell the backend that audio recording has ended
      socket.send("END_OF_AUDIO");
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Header */}
      <header className="border-b border-slate-800 px-6 py-5">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-2xl font-bold">
            SpeechFlow
          </h1>

          <p className="mt-1 text-sm text-slate-400">
            Real-time multilingual speech transcription
          </p>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto max-w-5xl px-6 py-12">
        {/* Live transcription section */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-8">
          <div className="text-center">
            <h2 className="text-2xl font-semibold">
              Live Transcription
            </h2>

            <p className="mt-2 text-slate-400">
              Speak in English, Hindi, Tamil, or a mix
              of languages.
            </p>

            {/* Recording status */}
            <p className="mt-5 text-sm text-blue-400">
              Status: {status}
            </p>

            {/* Start and stop buttons */}
            {!isRecording ? (
              <button
                type="button"
                onClick={startRecording}
                className="mt-8 rounded-full bg-blue-600 px-8 py-3 font-medium hover:bg-blue-500"
              >
                Start Recording
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="mt-8 rounded-full bg-red-600 px-8 py-3 font-medium hover:bg-red-500"
              >
                Stop Recording
              </button>
            )}

            {/* Error messages */}
            {error && (
              <p className="mt-4 text-sm text-red-400">
                {error}
              </p>
            )}

            {/* Transcription display */}
            <div className="mt-8 min-h-48 rounded-xl bg-slate-800 p-6 text-left">
              <p className="mb-3 text-sm text-slate-400">
                Transcription
              </p>

              <p className="whitespace-pre-wrap text-white">
                {finalText}

                {interimText && (
                  <span className="text-slate-400">
                    {" "}
                    {interimText}
                  </span>
                )}
              </p>

              {/* Empty state */}
              {!finalText && !interimText && (
                <p className="text-slate-500">
                  Waiting for speech...
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Transcription history */}
        <TranscriptionHistory
          refreshKey={historyRefreshKey}
        />
      </main>
    </div>
  );
}

export default App;
