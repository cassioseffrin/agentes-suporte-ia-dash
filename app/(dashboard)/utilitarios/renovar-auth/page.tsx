"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import {
  CloudUpload as UploadIcon,
  CheckCircle,
  ErrorOutline,
  InfoOutlined,
  InsertDriveFile as FileIcon,
  Close as CloseIcon,
  WifiProtectedSetup as RefreshStatusIcon,
  Circle as DotIcon,
  Apple as AppleIcon,
  Window as WindowsIcon,
  SmartToy as AgentIcon,
  ExpandMore as ExpandIcon,
  Edit as EditIcon,
  DeleteOutline as DeleteIcon,
} from "@mui/icons-material";
import { useI18n } from "../../../i18n/I18nContext";

const API = process.env.NEXT_PUBLIC_API_URL || "https://assistant.arpasistemas.com.br";
const API_KEY = process.env.NEXT_PUBLIC_BACKEND_API_KEY || "";

type Status = "idle" | "dragging" | "ready" | "uploading" | "success" | "error";

interface UploadResult {
  valid: boolean;
  saved: boolean;
  bytes: number;
  cookies_count: number;
  message: string;
  profile: string;
}

interface ProfileAgent {
  id: string;
  name: string;
  title: string;
  logo_base64?: string | null;
}

interface ProfileStatus {
  profile: string;
  agents: ProfileAgent[];
  exists: boolean;
  valid: boolean;
  cookies_count: number;
  expires_at: string | null;
  file_age_hours: number | null;
  renewed_at?: string | null;
  message: string;
}

export default function RenovarAuthPage() {
  const { t, tr, formatDateTime } = useI18n();
  const [profiles, setProfiles] = useState<ProfileStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [os, setOs] = useState<"mac" | "windows">("windows");
  const [cliVersion, setCliVersion] = useState<string | null>(null);

  // New Profile inline creation
  const [isAddingProfile, setIsAddingProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");

  // Renaming state
  const [isRenamingProfile, setIsRenamingProfile] = useState(false);
  const [renamingName, setRenamingName] = useState("");
  const [renameLoading, setRenameLoading] = useState(false);
  const [showRenameWarning, setShowRenameWarning] = useState(false);

  // Delete state (confirmação digitando o nome do profile)
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Upload state per profile
  const [uploadStatus, setUploadStatus] = useState<Status>("idle");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSaveNewProfile = () => {
    const name = newProfileName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "");
    if (!name) return;

    if (profiles.some((p) => p.profile === name)) {
      alert(t("renewAuth.profileExists"));
      return;
    }

    const tempProfile: ProfileStatus = {
      profile: name,
      agents: [],
      exists: false,
      valid: false,
      cookies_count: 0,
      expires_at: null,
      file_age_hours: null,
      message: t("renewAuth.awaitingUpload"),
    };

    setProfiles((prev) => [...prev, tempProfile]);
    setSelectedProfile(name);
    setIsAddingProfile(false);
    setNewProfileName("");
  };

  const fetchProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/authStatus/all`);
      if (res.ok) {
        const json = await res.json();
        const list: ProfileStatus[] = json.profiles ?? [];
        setProfiles(list);
        if (!selectedProfile && list.length > 0) {
          setSelectedProfile(list[0].profile);
        }
      }
    } catch {
      setProfiles([]);
    } finally {
      setLoading(false);
    }
  }, [selectedProfile]);

  const fetchVersion = useCallback(async () => {
    try {
      const res = await fetch(`${API}/notebooklm-version`);
      if (res.ok) {
        const json = await res.json();
        if (json.version) {
          setCliVersion(json.version);
        }
      }
    } catch (e) {
      console.error("Erro ao carregar versão:", e);
    }
  }, []);

  useEffect(() => {
    fetchProfiles();
    fetchVersion();
  }, [fetchProfiles, fetchVersion]);

  const handleRenameProfile = async () => {
    if (!selectedProfile) return;
    const oldP = selectedProfile;
    const newP = renamingName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "");
    if (!newP) return;

    if (newP === oldP) {
      setIsRenamingProfile(false);
      return;
    }

    if (profiles.some((p) => p.profile === newP)) {
      alert(t("renewAuth.profileExists"));
      return;
    }

    setRenameLoading(true);
    try {
      const res = await fetch(`${API}/renameProfile`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
          old_profile: oldP,
          new_profile: newP,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || t("renewAuth.renameError"));
      }

      alert(data.message || t("renewAuth.renameSuccess"));
      setIsRenamingProfile(false);
      setSelectedProfile(newP);
      await fetchProfiles();
    } catch (err: any) {
      alert(err.message || t("renewAuth.renameConnectionError"));
    } finally {
      setRenameLoading(false);
    }
  };

  const openDeleteModal = () => {
    setDeleteConfirmText("");
    setDeleteError(null);
    setShowDeleteModal(true);
  };

  const closeDeleteModal = () => {
    if (deleteLoading) return;
    setShowDeleteModal(false);
    setDeleteConfirmText("");
    setDeleteError(null);
  };

  const handleDeleteProfile = async () => {
    if (!selectedProfile || deleteConfirmText !== selectedProfile) return;
    const target = selectedProfile;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const res = await fetch(`${API}/deleteProfile`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({ profile: target, confirm: deleteConfirmText }),
      });
      const data = await res.json().catch(() => ({}));
      // 404 = profile só existia localmente (criado aqui, sem upload): basta removê-lo da lista
      if (!res.ok && res.status !== 404) {
        throw new Error(data.detail || t("renewAuth.deleteError"));
      }
      setShowDeleteModal(false);
      setDeleteConfirmText("");
      setProfiles((prev) => prev.filter((p) => p.profile !== target));
      resetUpload();
      setIsRenamingProfile(false);
      setSelectedProfile(null); // dispara o refetch e seleciona o primeiro profile restante
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : t("renewAuth.deleteError"));
    } finally {
      setDeleteLoading(false);
    }
  };

  const currentProfile = profiles.find((p) => p.profile === selectedProfile) || null;

  const acceptFile = useCallback((f: File) => {
    if (!f.name.endsWith(".json")) {
      setUploadError(t("renewAuth.selectValidJson"));
      setUploadStatus("error");
      return;
    }
    setUploadFile(f);
    setUploadStatus("ready");
    setUploadResult(null);
    setUploadError(null);
  }, [t]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const f = e.dataTransfer.files?.[0];
      if (f) acceptFile(f);
    },
    [acceptFile]
  );

  const handleUpload = async () => {
    if (!uploadFile || !selectedProfile) return;
    setUploadStatus("uploading");
    setUploadResult(null);
    setUploadError(null);

    const formData = new FormData();
    formData.append("file", uploadFile);
    formData.append("profile", selectedProfile);

    try {
      const res = await fetch(`${API}/uploadAuthState?profile=${encodeURIComponent(selectedProfile)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${API_KEY}` },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || `HTTP ${res.status}`);
      setUploadResult(json);
      setUploadStatus("success");
      setTimeout(() => fetchProfiles(), 1500);
    } catch (e: unknown) {
      setUploadError(e instanceof Error ? e.message : t("renewAuth.unknownError"));
      setUploadStatus("error");
    }
  };

  const resetUpload = () => {
    setUploadFile(null);
    setUploadStatus("idle");
    setUploadResult(null);
    setUploadError(null);
  };

  const selectProfile = (profileName: string) => {
    setSelectedProfile(profileName);
    resetUpload();
    setIsRenamingProfile(false);
  };

  const isDragging = uploadStatus === "dragging";
  const isUploading = uploadStatus === "uploading";

  const getExpiresLabel = (expiresAt: string | null) => {
    if (!expiresAt) return null;
    const d = new Date(expiresAt);
    const now = new Date();
    const diffMs = d.getTime() - now.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    if (diffMs < 0) return t("renewAuth.expired");
    if (diffDays > 0) return `${diffDays}d ${diffHours}h`;
    if (diffHours > 0) return `${diffHours}h`;
    return t("renewAuth.soon");
  };

  return (
    <div style={{ animation: "fadeIn 0.3s ease", maxWidth: 900 }}>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>
            {t("renewAuth.title")}
          </h1>
          {cliVersion && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "var(--accent, #bd4140)",
                background: "rgba(189, 65, 64, 0.08)",
                border: "1px solid rgba(189, 65, 64, 0.2)",
                padding: "3px 8px",
                borderRadius: 12,
                fontFamily: "monospace",
              }}
            >
              {cliVersion}
            </span>
          )}
        </div>
        <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 4, marginBottom: 0 }}>
          {t("renewAuth.subtitle")}
        </p>
      </div>

      <div style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
        {/* Left: Profile list and details warning */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, width: 260, flexShrink: 0 }}>
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              padding: 16,
              maxHeight: "calc(100vh - 430px)",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "var(--text-muted)",
                }}
              >
                {t(profiles.length === 1 ? "renewAuth.profilesCountOne" : "renewAuth.profilesCountOther", { n: profiles.length })}
              </div>
              <button
                onClick={fetchProfiles}
                disabled={loading}
                title={t("common.refresh")}
                style={{
                  background: "none",
                  border: "none",
                  cursor: loading ? "default" : "pointer",
                  color: "var(--text-muted)",
                  padding: 4,
                  borderRadius: 6,
                  opacity: loading ? 0.4 : 1,
                  display: "flex",
                }}
              >
                <RefreshStatusIcon
                  fontSize="small"
                  style={{ animation: loading ? "spin 1s linear infinite" : "none" }}
                />
              </button>
            </div>

            {loading && profiles.length === 0 ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--text-muted)", fontSize: 13 }}>
                {t("renewAuth.loadingProfiles")}
              </div>
            ) : profiles.length === 0 ? (
              <div style={{ textAlign: "center", padding: 32, color: "var(--text-muted)", fontSize: 13 }}>
                {t("renewAuth.noProfiles")}
                Configure o campo &quot;Profile NotebookLM&quot; nos agentes.
              </div>
            ) : (
              profiles.map((p) => {
                const isSelected = selectedProfile === p.profile;
                return (
                  <div
                    key={p.profile}
                    onClick={() => selectProfile(p.profile)}
                    style={{
                      padding: "12px 14px",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid",
                      borderColor: isSelected ? "var(--accent)" : "var(--border)",
                      background: isSelected ? "var(--accent-light)" : "var(--bg-card)",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      marginBottom: 8,
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected)
                        (e.currentTarget as HTMLElement).style.borderColor = "var(--border-light)";
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected)
                        (e.currentTarget as HTMLElement).style.borderColor = "var(--border)";
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <div
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: p.valid ? "#10b981" : p.exists ? "#f59e0b" : "#ef4444",
                          boxShadow: p.valid
                            ? "0 0 4px rgba(16,185,129,0.6)"
                            : "none",
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: isSelected ? "var(--accent)" : "var(--text-primary)",
                          fontFamily: "monospace",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {p.profile}
                      </span>
                    </div>
                    {/* Agent count */}
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 16 }}>
                      {t(p.agents.length === 1 ? "renewAuth.agentsCountOne" : "renewAuth.agentsCountOther", { n: p.agents.length })}
                      {p.exists && p.expires_at && (
                        <span
                          style={{
                            marginLeft: 8,
                            color: p.valid ? "var(--text-muted)" : "var(--danger)",
                            fontWeight: p.valid ? 400 : 600,
                          }}
                        >
                          ⏰ {getExpiresLabel(p.expires_at)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Add profile section */}
            {!isAddingProfile ? (
              <button
                onClick={() => setIsAddingProfile(true)}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  marginTop: 12,
                  borderRadius: "var(--radius-sm)",
                  border: "1px dashed var(--border)",
                  background: "transparent",
                  color: "var(--text-secondary)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  const target = e.currentTarget as HTMLElement;
                  target.style.borderColor = "var(--accent)";
                  target.style.color = "var(--accent)";
                  target.style.background = "var(--accent-light)";
                }}
                onMouseLeave={(e) => {
                  const target = e.currentTarget as HTMLElement;
                  target.style.borderColor = "var(--border)";
                  target.style.color = "var(--text-secondary)";
                  target.style.background = "transparent";
                }}
              >
                {t("renewAuth.addProfile")}
              </button>
            ) : (
              <div
                style={{
                  marginTop: 12,
                  padding: 10,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--bg-card)",
                  border: "1px solid var(--border)",
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6, color: "var(--text-secondary)" }}>
                  {t("renewAuth.newProfileName")}
                </div>
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ""))}
                  placeholder={t("renewAuth.newProfilePlaceholder")}
                  style={{
                    width: "100%",
                    padding: "6px 10px",
                    borderRadius: 4,
                    border: "1px solid var(--border)",
                    background: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    fontSize: 12,
                    fontFamily: "monospace",
                    outline: "none",
                    marginBottom: 8,
                  }}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveNewProfile();
                    if (e.key === "Escape") {
                      setIsAddingProfile(false);
                      setNewProfileName("");
                    }
                  }}
                />
                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                  <button
                    onClick={() => {
                      setIsAddingProfile(false);
                      setNewProfileName("");
                    }}
                    style={{
                      padding: "4px 8px",
                      fontSize: 11,
                      background: "none",
                      border: "none",
                      color: "var(--text-muted)",
                      cursor: "pointer",
                    }}
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    onClick={handleSaveNewProfile}
                    disabled={!newProfileName.trim()}
                    style={{
                      padding: "4px 10px",
                      fontSize: 11,
                      borderRadius: 4,
                      background: "var(--accent)",
                      border: "none",
                      color: "white",
                      fontWeight: 600,
                      cursor: newProfileName.trim() ? "pointer" : "not-allowed",
                      opacity: newProfileName.trim() ? 1 : 0.5,
                    }}
                  >
                  {t("renewAuth.confirm")}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Info Box about cookie-based expiration */}
          <div
            style={{
              background: "rgba(245,158,11,0.04)",
              border: "1px solid rgba(245,158,11,0.15)",
              borderRadius: "var(--radius)",
              padding: 12,
              fontSize: 11,
              lineHeight: 1.45,
              color: "var(--text-secondary)",
            }}
          >
            <div style={{ fontWeight: 600, color: "var(--warning, #f59e0b)", marginBottom: 6, display: "flex", alignItems: "center", gap: 4 }}>
              {t("renewAuth.validityTitle")}
            </div>
            <p style={{ margin: 0, marginBottom: 8 }}>
              {tr("renewAuth.validity1", { example: <code>27d 23h</code>, file: <code>storage_state.json</code> })}
            </p>
            <p style={{ margin: 0, marginBottom: 8, fontSize: 10, opacity: 0.85 }}>
              {tr("renewAuth.validity2", { fn: <code>min(expires)</code> })}
            </p>
            <p style={{ margin: 0, marginBottom: 8, fontSize: 10, opacity: 0.85 }}>
              {tr("renewAuth.validity3", { cmd: <code>notebooklm login</code>, file: <code>storage_state.json</code> })}
            </p>
            <p style={{ margin: 0, fontSize: 10, opacity: 0.85 }}>
              {t("renewAuth.validity4")}
            </p>
            <p style={{ margin: "8px 0 0 0", fontSize: 10, color: "var(--text-muted)", borderTop: "1px dashed var(--border)", paddingTop: 8 }}>
              ⚠️ <strong>{t("renewAuth.validityNoteLabel")}</strong> {t("renewAuth.validityNote")}
            </p>
          </div>
        </div>

        {/* Right: Profile detail & upload */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {!currentProfile ? (
            <div
              style={{
                background: "var(--bg-card)",
                border: "1px dashed var(--border)",
                borderRadius: "var(--radius)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: 64,
                color: "var(--text-muted)",
                gap: 12,
              }}
            >
              <RefreshStatusIcon sx={{ fontSize: 48, opacity: 0.3 }} />
              <span style={{ fontSize: 14 }}>
                {t("renewAuth.selectProfile")}
              </span>
            </div>
          ) : (
            <div style={{ animation: "fadeIn 0.2s ease" }}>
              {/* Profile header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: "linear-gradient(135deg, var(--accent), var(--accent-hover, #a03534))",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  🔑
                </div>
                <div style={{ flex: 1 }}>
                  {isRenamingProfile ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="text"
                        value={renamingName}
                        onChange={(e) => setRenamingName(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ""))}
                        style={{
                          padding: "4px 8px",
                          borderRadius: 4,
                          border: "1px solid var(--border)",
                          background: "var(--bg-surface)",
                          color: "var(--text-primary)",
                          fontSize: 14,
                          fontFamily: "monospace",
                          outline: "none",
                          width: "150px",
                        }}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameProfile();
                          if (e.key === "Escape") setIsRenamingProfile(false);
                        }}
                        disabled={renameLoading}
                      />
                      <button
                        onClick={handleRenameProfile}
                        disabled={renameLoading || !renamingName.trim()}
                        style={{
                          background: "var(--accent)",
                          border: "none",
                          color: "white",
                          borderRadius: 4,
                          padding: "4px 8px",
                          fontSize: 12,
                          cursor: (renameLoading || !renamingName.trim()) ? "not-allowed" : "pointer",
                          fontWeight: 600,
                          opacity: (renameLoading || !renamingName.trim()) ? 0.5 : 1,
                        }}
                      >
                        {renameLoading ? t("renewAuth.saving") : t("renewAuth.save")}
                      </button>
                      <button
                        onClick={() => setIsRenamingProfile(false)}
                        disabled={renameLoading}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--text-muted)",
                          cursor: renameLoading ? "not-allowed" : "pointer",
                          fontSize: 12,
                        }}
                      >
                        {t("common.cancel")}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: 18, fontFamily: "monospace" }}>
                        {currentProfile.profile}
                      </span>
                      <button
                        onClick={() => {
                          setShowRenameWarning(true);
                        }}
                        title={t("renewAuth.renameProfile")}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--text-muted)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          padding: 4,
                          borderRadius: 4,
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = "var(--accent)";
                          e.currentTarget.style.background = "var(--bg-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = "var(--text-muted)";
                          e.currentTarget.style.background = "none";
                        }}
                      >
                        <EditIcon sx={{ fontSize: 14 }} />
                      </button>
                      <button
                        onClick={openDeleteModal}
                        title={t("renewAuth.deleteProfile")}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--text-muted)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          padding: 4,
                          borderRadius: 4,
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = "var(--danger)";
                          e.currentTarget.style.background = "var(--bg-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = "var(--text-muted)";
                          e.currentTarget.style.background = "none";
                        }}
                      >
                        <DeleteIcon sx={{ fontSize: 16 }} />
                      </button>
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {t(currentProfile.agents.length === 1 ? "renewAuth.associatedAgentsOne" : "renewAuth.associatedAgentsOther", { n: currentProfile.agents.length })}
                  </div>
                </div>
              </div>

              {/* Agents using this profile */}
              {currentProfile.agents.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    marginBottom: 16,
                  }}
                >
                  {currentProfile.agents.map((a) => (
                    <div
                      key={a.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 10px",
                        borderRadius: 6,
                        background: "var(--bg-hover)",
                        border: "1px solid var(--border)",
                        fontSize: 12,
                        color: "var(--text-secondary)",
                      }}
                    >
                      {a.logo_base64 ? (
                        <img
                          src={a.logo_base64}
                          alt={a.title}
                          style={{
                            width: 18,
                            height: 18,
                            objectFit: "contain",
                            borderRadius: 4,
                            background: "#fff",
                            padding: 1,
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <AgentIcon sx={{ fontSize: 14, color: "var(--accent)" }} />
                      )}
                      {a.title}
                      <span style={{ fontFamily: "monospace", fontSize: 10, color: "var(--text-muted)" }}>
                        {a.name}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Auth Status Card */}
              <div
                style={{
                  background: currentProfile.valid
                    ? "rgba(16,185,129,0.07)"
                    : currentProfile.exists
                      ? "rgba(245,158,11,0.07)"
                      : "rgba(239,68,68,0.07)",
                  border: `1px solid ${currentProfile.valid
                    ? "rgba(16,185,129,0.25)"
                    : currentProfile.exists
                      ? "rgba(245,158,11,0.25)"
                      : "rgba(239,68,68,0.25)"
                    }`,
                  borderRadius: "var(--radius)",
                  padding: "16px 20px",
                  marginBottom: 20,
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  transition: "all 0.3s ease",
                }}
              >
                <div
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    flexShrink: 0,
                    background: currentProfile.valid
                      ? "#10b981"
                      : currentProfile.exists
                        ? "#f59e0b"
                        : "#ef4444",
                    boxShadow: currentProfile.valid
                      ? "0 0 6px rgba(16,185,129,0.6)"
                      : "none",
                    animation: currentProfile.valid ? "pulse-glow 2s infinite" : "none",
                  }}
                />

                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: currentProfile.valid
                        ? "var(--success)"
                        : currentProfile.exists
                          ? "var(--warning, #f59e0b)"
                          : "var(--danger)",
                      marginBottom: 4,
                    }}
                  >
                    {currentProfile.message}
                  </div>
                  {currentProfile.exists && (
                    <div
                      style={{
                        display: "flex",
                        gap: 16,
                        fontSize: 12,
                        color: "var(--text-muted)",
                        flexWrap: "wrap",
                      }}
                    >
                      <span>🍪 {currentProfile.cookies_count} cookies</span>
                      {currentProfile.renewed_at && (
                        <span>
                          {t("renewAuth.renewedAt", {
                            date: formatDateTime(currentProfile.renewed_at, {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            }),
                          })}
                        </span>
                      )}
                      {currentProfile.file_age_hours !== null && (
                        <span>{t("renewAuth.updatedAgo", { h: currentProfile.file_age_hours })}</span>
                      )}
                      {currentProfile.expires_at && (
                        <span
                          style={{
                            color: currentProfile.valid ? "var(--text-muted)" : "var(--danger)",
                            fontWeight: 500,
                          }}
                        >
                          {t("renewAuth.expiresIn", { label: getExpiresLabel(currentProfile.expires_at) ?? "" })}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setUploadStatus("dragging");
                }}
                onDragLeave={() => {
                  if (uploadStatus === "dragging")
                    setUploadStatus(uploadFile ? "ready" : "idle");
                }}
                onDrop={handleDrop}
                onClick={() => !uploadFile && inputRef.current?.click()}
                style={{
                  border: `2px dashed ${isDragging
                    ? "var(--accent)"
                    : uploadFile
                      ? "rgba(16,185,129,0.5)"
                      : "rgba(189, 65, 64, 0.5)"
                    }`,
                  borderRadius: "var(--radius)",
                  padding: "36px 24px",
                  textAlign: "center",
                  cursor: uploadFile ? "default" : "pointer",
                  background: isDragging
                    ? "rgba(189, 65, 64, 0.08)"
                    : uploadFile
                      ? "rgba(16,185,129,0.05)"
                      : "rgba(189, 65, 64, 0.03)",
                  transition: "all 0.2s ease",
                  marginBottom: 16,
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".json"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) acceptFile(f);
                  }}
                />

                {uploadFile ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: "rgba(16,185,129,0.12)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <FileIcon sx={{ color: "#10b981", fontSize: 24 }} />
                    </div>
                    <div style={{ textAlign: "left" }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>
                        {uploadFile.name}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                        {(uploadFile.size / 1024).toFixed(1)} KB · profile: <strong>{selectedProfile}</strong>
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        resetUpload();
                      }}
                      style={{
                        marginLeft: 8,
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "var(--text-muted)",
                        display: "flex",
                        padding: 4,
                        borderRadius: 4,
                      }}
                    >
                      <CloseIcon fontSize="small" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 14,
                        background: isDragging
                          ? "rgba(189, 65, 64, 0.15)"
                          : "rgba(189, 65, 64, 0.08)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        margin: "0 auto 14px",
                        transition: "all 0.2s ease",
                        transform: isDragging ? "scale(1.1)" : "scale(1)",
                      }}
                    >
                      <UploadIcon sx={{ color: "var(--accent)", fontSize: 26 }} />
                    </div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        color: "var(--text-primary)",
                        marginBottom: 4,
                      }}
                    >
                      {isDragging
                        ? t("renewAuth.dropHere")
                        : t("renewAuth.dragFile", { profile: selectedProfile })}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                      {t("renewAuth.orWord")}{" "}
                      <span
                        style={{
                          color: "var(--accent)",
                          fontWeight: 500,
                          textDecoration: "underline",
                        }}
                      >
                        {t("renewAuth.clickToSelect")}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Upload Button */}
              {uploadFile && uploadStatus !== "success" && (
                <button
                  onClick={handleUpload}
                  disabled={isUploading}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 32px",
                    borderRadius: "var(--radius-sm)",
                    border: "none",
                    background: isUploading
                      ? "var(--bg-hover)"
                      : "linear-gradient(135deg, var(--accent, #bd4140), var(--accent-hover, #a03534))",
                    color: "#fff",
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: isUploading ? "not-allowed" : "pointer",
                    transition: "all 0.2s ease",
                    fontFamily: "Inter, sans-serif",
                    boxShadow: isUploading
                      ? "none"
                      : "0 4px 16px rgba(189, 65, 64, 0.35)",
                    width: "100%",
                    justifyContent: "center",
                    marginBottom: 16,
                  }}
                >
                  {isUploading ? (
                    <>
                      <span className="spinner" /> {t("renewAuth.uploading", { profile: selectedProfile })}
                    </>
                  ) : (
                    <>
                      <UploadIcon /> {t("renewAuth.upload", { profile: selectedProfile })}
                    </>
                  )}
                </button>
              )}

              {/* Success */}
              {uploadStatus === "success" && uploadResult && (
                <div style={{ animation: "fadeIn 0.3s ease" }}>
                  <div
                    style={{
                      ...feedbackCardStyle,
                      background: "rgba(16,185,129,0.08)",
                      border: "1px solid rgba(16,185,129,0.25)",
                    }}
                  >
                    <CheckCircle sx={{ color: "var(--success)", fontSize: 24, flexShrink: 0 }} />
                    <div>
                      <div
                        style={{
                          color: "var(--success)",
                          fontWeight: 600,
                          marginBottom: 6,
                          fontSize: 15,
                        }}
                      >
                        {uploadResult.valid
                          ? t("renewAuth.authRenewed")
                          : t("renewAuth.fileSavedPending")}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: "var(--text-secondary)",
                          lineHeight: 1.6,
                        }}
                      >
                        {uploadResult.message}
                      </div>
                      <div
                        style={{
                          marginTop: 10,
                          display: "flex",
                          gap: 16,
                          fontSize: 12,
                          color: "var(--text-muted)",
                        }}
                      >
                        <span>📦 {(uploadResult.bytes / 1024).toFixed(1)} KB</span>
                        <span>🍪 {uploadResult.cookies_count} cookies</span>
                      </div>
                    </div>
                  </div>
                  <button onClick={resetUpload} style={secondaryBtnStyle}>
                    {t("renewAuth.sendAnother")}
                  </button>
                </div>
              )}

              {/* Error */}
              {uploadStatus === "error" && (
                <div style={{ animation: "fadeIn 0.3s ease" }}>
                  <div
                    style={{
                      ...feedbackCardStyle,
                      background: "rgba(239,68,68,0.08)",
                      border: "1px solid rgba(239,68,68,0.25)",
                    }}
                  >
                    <ErrorOutline sx={{ color: "var(--danger)", fontSize: 24, flexShrink: 0 }} />
                    <div>
                      <div style={{ color: "var(--danger)", fontWeight: 600, marginBottom: 4 }}>
                        {t("renewAuth.uploadFailed")}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: "var(--text-secondary)",
                          lineHeight: 1.6,
                        }}
                      >
                        {uploadError}
                      </div>
                    </div>
                  </div>
                  <button onClick={resetUpload} style={secondaryBtnStyle}>
                    {t("renewAuth.tryAgain")}
                  </button>
                </div>
              )}

              {/* Instructions */}
              <div style={infoCardStyle}>
                <InfoOutlined sx={{ color: "var(--accent)", fontSize: 22, flexShrink: 0, mt: "2px" }} />
                <div
                  style={{
                    fontSize: 13,
                    color: "var(--text-secondary)",
                    lineHeight: 1.8,
                    width: "100%",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 16,
                    }}
                  >
                    <strong style={{ color: "var(--text-primary)", fontSize: 15 }}>
                      {t("renewAuth.howTo")}
                    </strong>
                    <div
                      style={{
                        display: "flex",
                        background: "var(--bg-hover)",
                        padding: 3,
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                      }}
                    >
                      <button
                        onClick={() => setOs("windows")}
                        style={{
                          ...osToggleBtnStyle,
                          background: os === "windows" ? "var(--bg-surface)" : "transparent",
                          color: os === "windows" ? "var(--text-primary)" : "var(--text-muted)",
                          boxShadow: os === "windows" ? "0 2px 4px rgba(0,0,0,0.1)" : "none",
                        }}
                      >
                        <WindowsIcon sx={{ fontSize: 16 }} /> Windows
                      </button>
                      <button
                        onClick={() => setOs("mac")}
                        style={{
                          ...osToggleBtnStyle,
                          background: os === "mac" ? "var(--bg-surface)" : "transparent",
                          color: os === "mac" ? "var(--text-primary)" : "var(--text-muted)",
                          boxShadow: os === "mac" ? "0 2px 4px rgba(0,0,0,0.1)" : "none",
                        }}
                      >
                        <AppleIcon sx={{ fontSize: 16 }} /> Mac
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                    {/* Step 1 */}
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={stepNumberStyle}>1</span> {t("renewAuth.step1")}
                      </div>
                      <div style={{ marginLeft: 30, marginTop: 8 }}>
                        {os === "mac" ? (
                          <code style={terminalStyle}>
                            cd ~/dev/agentes-suporte-ia && source venv/bin/activate
                            <br />
                            {t("renewAuth.firstTime")} pip install -U &quot;notebooklm-py[browser,cookies,headless]&quot; && python -m playwright install chromium
                          </code>
                        ) : (
                          <code style={terminalStyle}>
                            cd %USERPROFILE%\dev\agentes-suporte-ia && venv\Scripts\activate
                            <br />
                            {t("renewAuth.firstTime")} pip install -U &quot;notebooklm-py[browser,cookies,headless]&quot; && python -m playwright install chromium
                          </code>
                        )}
                      </div>
                    </div>

                    {/* Step 2 */}
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={stepNumberStyle}>2</span>{" "}
                        {tr("renewAuth.step2", { profile: <code style={codeStyle}>{selectedProfile}</code> })}
                      </div>
                      <div style={{ marginLeft: 30, marginTop: 8 }}>
                        <code style={terminalStyle}>
                          {t("renewAuth.corruptedSession")}
                          <br />
                          notebooklm -p {selectedProfile} auth logout
                          <br />
                          {os === "mac"
                            ? `notebooklm -p ${selectedProfile} login --fresh --browser chrome`
                            : `notebooklm -p ${selectedProfile} login --fresh`}
                        </code>
                      </div>
                      <ul style={{ margin: "8px 0 0 30px", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4, fontSize: 12, opacity: 0.85 }}>
                        <li>
                          • {tr("renewAuth.freshHint", { flag: <code style={codeStyle}>--fresh</code> })}
                        </li>
                        <li>
                          • {t("renewAuth.loginHint")}
                        </li>
                        <li>
                          {os === "mac"
                            ? `• ${t("renewAuth.macChrome")}`
                            : `• ${t("renewAuth.winChromium")}`}
                        </li>
                      </ul>
                    </div>

                    {/* Step 3 */}
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={stepNumberStyle}>3</span> {t("renewAuth.step3")}
                      </div>
                      <div style={{ marginLeft: 30, marginTop: 8 }}>
                        <code style={terminalStyle}>
                          notebooklm -p {selectedProfile} auth check --test
                        </code>
                      </div>
                      <p style={{ margin: "8px 0 4px 30px", fontSize: 12, opacity: 0.85, lineHeight: 1.5 }}>
                        {tr("renewAuth.missingCookies", {
                          sid: <code style={codeStyle}>SID</code>,
                          psidts: <code style={codeStyle}>__Secure-1PSIDTS</code>,
                        })}
                      </p>
                      <div style={{ marginLeft: 30 }}>
                        <code style={terminalStyle}>
                          {os === "mac"
                            ? `notebooklm -p ${selectedProfile} login --browser-cookies chrome`
                            : `notebooklm -p ${selectedProfile} login --browser-cookies firefox`}
                        </code>
                      </div>
                      <p style={{ margin: "4px 0 0 30px", fontSize: 12, fontStyle: "italic", opacity: 0.8 }}>
                        {os === "mac"
                          ? t("renewAuth.macKeychain")
                          : t("renewAuth.winFirefox")}
                      </p>
                    </div>

                    {/* Step 4 */}
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={stepNumberStyle}>4</span> {t("renewAuth.step4")}
                      </div>
                      <p style={{ margin: "4px 0 8px 30px", opacity: 0.8 }}>
                        {t("renewAuth.fileGeneratedAt")}{" "}
                        <code style={codeStyle}>
                          {os === "mac"
                            ? `~/.notebooklm/profiles/${selectedProfile}/storage_state.json`
                            : `C:\\Users\\${t("renewAuth.winUser")}\\.notebooklm\\profiles\\${selectedProfile}\\storage_state.json`}
                        </code>
                        .
                      </p>
                      <div style={{ marginLeft: 30 }}>
                        <code style={terminalStyle}>
                          {os === "mac"
                            ? `cp ~/.notebooklm/profiles/${selectedProfile}/storage_state.json ~/Desktop`
                            : `copy %USERPROFILE%\\.notebooklm\\profiles\\${selectedProfile}\\storage_state.json %USERPROFILE%\\Desktop`}
                        </code>
                      </div>
                      <p
                        style={{
                          margin: "8px 0 0 30px",
                          fontSize: 12,
                          fontStyle: "italic",
                        }}
                      >
                        {t("renewAuth.dragFromDesktop")}
                      </p>
                    </div>

                    {/* Step 5 — master token (renovação automática no servidor) */}
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={stepNumberStyle}>5</span> {t("renewAuth.step5")}
                      </div>
                      <p style={{ margin: "4px 0 8px 30px", opacity: 0.8, lineHeight: 1.5 }}>
                        {t("renewAuth.masterTokenIntro")}
                      </p>
                      <div style={{ marginLeft: 30 }}>
                        <code style={terminalStyle}>
                          {`notebooklm -p ${selectedProfile} login --master-token --account ${t("renewAuth.masterTokenEmail")}`}
                          <br />
                          {os === "mac"
                            ? `open ~/.notebooklm/profiles/${selectedProfile}`
                            : `explorer %USERPROFILE%\\.notebooklm\\profiles\\${selectedProfile}`}
                        </code>
                      </div>
                      <p style={{ margin: "8px 0 4px 30px", fontSize: 12, opacity: 0.85, lineHeight: 1.5 }}>
                        {tr("renewAuth.masterTokenUpload", { file: <code style={codeStyle}>master_token.json</code> })}
                      </p>
                      <p style={{ margin: "4px 0 0 30px", fontSize: 12, fontStyle: "italic", opacity: 0.8, lineHeight: 1.5 }}>
                        {t("renewAuth.masterTokenWarning")}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {showRenameWarning && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
        >
          <div
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              padding: "24px 28px",
              maxWidth: 480,
              width: "90%",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.4)",
            }}
          >
            <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--danger)", marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
              {t("renewAuth.alertTitle")}
            </h3>
            <p style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: "1.6", marginBottom: 20 }}>
              {t("renewAuth.renameWarning")}
            </p>
            <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 24 }}>
              {t("renewAuth.confirmQuestion")}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
              <button
                onClick={() => setShowRenameWarning(false)}
                style={{
                  padding: "8px 16px",
                  borderRadius: "var(--radius-sm)",
                  background: "transparent",
                  border: "1px solid var(--border)",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 600,
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--bg-hover)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                }}
              >
                {t("common.cancel")}
              </button>
              <button
                onClick={() => {
                  setShowRenameWarning(false);
                  if (currentProfile) {
                    setRenamingName(currentProfile.profile);
                    setIsRenamingProfile(true);
                  }
                }}
                style={{
                  padding: "8px 20px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--accent)",
                  border: "none",
                  color: "white",
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 700,
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--accent-hover)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "var(--accent)";
                }}
              >
              {t("renewAuth.yes")}
              </button>
            </div>
          </div>
        </div>
      )}
      {showDeleteModal && currentProfile && (() => {
        const blocked = currentProfile.agents.length > 0;
        const canDelete = !blocked && !deleteLoading && deleteConfirmText === currentProfile.profile;
        return (
          <div
            onClick={closeDeleteModal}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0, 0, 0, 0.75)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--danger)",
                borderRadius: "var(--radius)",
                padding: "24px 28px",
                maxWidth: 500,
                width: "90%",
                boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.4)",
              }}
            >
              <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--danger)", marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                <DeleteIcon sx={{ fontSize: 20 }} />
                {t("renewAuth.deleteTitle", { name: currentProfile.profile })}
              </h3>
              <p style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: "1.6", marginBottom: 16 }}>
                {t("renewAuth.deleteWarning")}
              </p>

              {blocked ? (
                <div style={{ border: "1px solid var(--danger)", borderRadius: "var(--radius-sm)", padding: "12px 14px", color: "var(--danger)", fontSize: 13, lineHeight: 1.5, marginBottom: 20 }}>
                  {t("renewAuth.deleteBlocked", { n: currentProfile.agents.length })}
                  <div style={{ marginTop: 6, color: "var(--text-secondary)" }}>
                    {currentProfile.agents.map((a) => a.title || a.name).join(", ")}
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 8 }}>
                    {t("renewAuth.deleteConfirmLabel")}{" "}
                    <code style={{ fontFamily: "monospace", fontWeight: 700, color: "var(--text-primary)" }}>
                      {currentProfile.profile}
                    </code>
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && canDelete) handleDeleteProfile();
                      if (e.key === "Escape") closeDeleteModal();
                    }}
                    onPaste={(e) => e.preventDefault()}
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    disabled={deleteLoading}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--border)",
                      background: "var(--bg-surface)",
                      color: "var(--text-primary)",
                      fontSize: 14,
                      fontFamily: "monospace",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                  {deleteError && (
                    <div style={{ marginTop: 10, fontSize: 13, color: "var(--danger)" }}>{deleteError}</div>
                  )}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
                <button
                  onClick={closeDeleteModal}
                  disabled={deleteLoading}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "var(--radius-sm)",
                    background: "transparent",
                    border: "1px solid var(--border)",
                    color: "var(--text-secondary)",
                    cursor: deleteLoading ? "not-allowed" : "pointer",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {t("common.cancel")}
                </button>
                {!blocked && (
                  <button
                    onClick={handleDeleteProfile}
                    disabled={!canDelete}
                    style={{
                      padding: "8px 20px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--danger)",
                      border: "none",
                      color: "white",
                      cursor: canDelete ? "pointer" : "not-allowed",
                      opacity: canDelete ? 1 : 0.45,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {deleteLoading ? t("renewAuth.deleting") : t("renewAuth.deleteConfirmButton")}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ---- Styles ----

const terminalStyle: React.CSSProperties = {
  background: "#0f172a",
  padding: "12px 16px",
  borderRadius: 8,
  fontSize: 12,
  color: "#38bdf8",
  fontFamily: "'Fira Code', monospace",
  display: "block",
  border: "1px solid rgba(56, 189, 248, 0.2)",
  lineHeight: 1.6,
  position: "relative",
  overflowX: "auto",
};

const stepNumberStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 22,
  height: 22,
  borderRadius: "50%",
  background: "var(--accent)",
  color: "#fff",
  fontSize: 11,
  fontWeight: 700,
};

const kbdStyle: React.CSSProperties = {
  background: "var(--bg-hover)",
  border: "1px solid var(--border)",
  borderRadius: 4,
  padding: "1px 6px",
  fontSize: 11,
  fontFamily: "sans-serif",
  boxShadow: "0 2px 0 var(--border)",
  color: "var(--text-primary)",
};

const codeStyle: React.CSSProperties = {
  background: "var(--bg-hover)",
  padding: "2px 6px",
  borderRadius: 4,
  fontSize: 12,
  color: "#fca5a5",
  fontFamily: "monospace",
};

const infoCardStyle: React.CSSProperties = {
  background: "rgba(189, 65, 64, 0.04)",
  border: "1px solid rgba(189, 65, 64, 0.15)",
  borderRadius: "var(--radius)",
  padding: "24px 20px",
  marginBottom: 24,
  display: "flex",
  gap: 16,
};

const feedbackCardStyle: React.CSSProperties = {
  borderRadius: "var(--radius)",
  padding: 20,
  display: "flex",
  alignItems: "flex-start",
  gap: 14,
  marginBottom: 16,
};

const secondaryBtnStyle: React.CSSProperties = {
  background: "none",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-sm)",
  padding: "8px 20px",
  color: "var(--text-secondary)",
  fontSize: 13,
  cursor: "pointer",
  fontFamily: "Inter, sans-serif",
  transition: "all 0.15s ease",
};

const osToggleBtnStyle: React.CSSProperties = {
  padding: "4px 12px",
  borderRadius: 6,
  border: "none",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 6,
  transition: "all 0.2s ease",
};
