
import { useEffect, useState } from "react";

const API_URL = `${import.meta.env.VITE_API_URL}/api/transcriptions/`;

function TranscriptionHistory({ refreshKey }) {
  const [transcriptions, setTranscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editedText, setEditedText] = useState("");

  async function fetchTranscriptions() {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(API_URL);

      if (!response.ok) {
        throw new Error("Unable to fetch transcription history");
      }

      const data = await response.json();
      setTranscriptions(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTranscriptions();
  }, [refreshKey]);

  function startEditing(item) {
    setEditingId(item.id);
    setEditedText(item.text);
  }

  function cancelEditing() {
    setEditingId(null);
    setEditedText("");
  }

  async function saveChanges(id) {
    try {
      const response = await fetch(`${API_URL}${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: editedText,
          language: null,
        }),
      });

      if (!response.ok) {
        throw new Error("Unable to update transcription");
      }

      cancelEditing();
      await fetchTranscriptions();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteTranscription(id) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this transcription?"
    );

    if (!confirmed) return;

    try {
      const response = await fetch(`${API_URL}${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Unable to delete transcription");
      }

      await fetchTranscriptions();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) {
    return (
      <p className="mt-6 text-slate-400">
        Loading history...
      </p>
    );
  }

  return (
    <section className="mt-10 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-xl font-semibold">
        Transcription History
      </h2>

      {error && (
        <p className="mt-4 text-sm text-red-400">
          {error}
        </p>
      )}

      {transcriptions.length === 0 ? (
        <p className="mt-4 text-slate-400">
          No previous transcriptions found.
        </p>
      ) : (
        <div className="mt-5 space-y-4">
          {transcriptions.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-slate-800 p-4"
            >
              {editingId === item.id ? (
                <div>
                  <textarea
                    value={editedText}
                    onChange={(event) =>
                      setEditedText(event.target.value)
                    }
                    rows={3}
                    className="w-full rounded-lg bg-slate-700 p-3 text-white outline-none"
                  />

                  <div className="mt-3 flex gap-3">
                    <button
                      onClick={() => saveChanges(item.id)}
                      disabled={!editedText.trim()}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm hover:bg-blue-500 disabled:opacity-50"
                    >
                      Save
                    </button>

                    <button
                      onClick={cancelEditing}
                      className="rounded-lg bg-slate-600 px-4 py-2 text-sm hover:bg-slate-500"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="whitespace-pre-wrap text-white">
                    {item.text}
                  </p>

                  <p className="mt-2 text-xs text-slate-400">
                    {new Date(item.created_at).toLocaleString()}
                  </p>

                  <div className="mt-3 flex gap-3">
                    <button
                      onClick={() => startEditing(item)}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm hover:bg-blue-500"
                    >
                      Edit
                    </button>

                    <button
                      onClick={() => deleteTranscription(item.id)}
                      className="rounded-lg bg-red-600 px-4 py-2 text-sm hover:bg-red-500"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default TranscriptionHistory;
