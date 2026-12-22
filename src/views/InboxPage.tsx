import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { queryKeys } from "../api/queryKeys";
import {
  createInboxThread,
  fetchInboxThreadDetail,
  fetchInboxThreads,
  fetchRecipients,
  markInboxThreadRead,
  replyInboxThread,
} from "../api/timeCollab";
import { ApiError } from "../api/client";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, Badge as UIButton } from "../components/ui/LayoutAddons";
import { 
  Plus, 
  Inbox as InboxIcon, 
  Star, 
  Send, 
  FileText, 
  AlertOctagon, 
  Trash2, 
  Tag, 
  Search, 
  SlidersHorizontal,
  ArrowLeft,
  Archive,
  Printer,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  RotateCw,
  Type,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  ListOrdered,
  Paperclip,
  Smile,
  Image,
  MoreVertical,
  Reply,
  Forward,
  X,
  Maximize2,
  Users,
  Check,
  Loader2,
  Code,
  Quote,
  Strikethrough,
  Table,
  AlignRight,
  AlignCenter,
  PanelLeftClose,
  PanelLeftOpen,
  Clock,
  Copy,
  FileDown,
  CheckCheck,
  Mail,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { getCollection, saveCollection } from "../lib/db";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { CardActionMenu } from "../components/ui/CardActionMenu";

const labels = [
  { color: "bg-[#35BFA3]", label: "HR" },
  { color: "bg-[#0E4D41]", label: "Leave Requests" },
  { color: "bg-[#A4ACAB]", label: "Interview" },
  { color: "bg-[#F8C947]", label: "Admin Notes" },
];

export default function InboxPage() {
  const { isApiMode, activeOrgId, user } = useAuth();
  const queryClient = useQueryClient();
  const apiEnabled = Boolean(isApiMode && activeOrgId && user?.id);
  const threadsQuery = useQuery({
    queryKey: apiEnabled ? queryKeys.inboxThreads(activeOrgId!, user!.id) : ["inbox-p", "none"],
    queryFn: () => fetchInboxThreads(activeOrgId!),
    enabled: apiEnabled,
  });
  const recipientsQuery = useQuery({
    queryKey: apiEnabled ? queryKeys.recipients(activeOrgId!, user!.id) : ["inbox-r", "none"],
    queryFn: () => fetchRecipients(activeOrgId!),
    enabled: apiEnabled,
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [currentCategory, setCurrentCategory] = React.useState("Inbox");
  const [selectedLabel, setSelectedLabel] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");

  // Compose Modal States
  const [isComposeOpen, setIsComposeOpen] = React.useState(false);
  const [composeModalMode, setComposeModalMode] = React.useState<"new" | "reply" | "forward">("new");
  const [composeTo, setComposeTo] = React.useState<any[]>([]);
  const [recipientInput, setRecipientInput] = React.useState("");
  const [showRecipientSuggestions, setShowRecipientSuggestions] = React.useState(false);
  const [composeSubject, setComposeSubject] = React.useState("");
  const [composeBody, setComposeBody] = React.useState("");
  const [composeAttachments, setComposeAttachments] = React.useState<any[]>([]);
  
  // Font & Typography States for Compose Modal
  const [composeFontFamily, setComposeFontFamily] = React.useState("Sans Serif");
  const [composeFontSize, setComposeFontSize] = React.useState("Normal");
  const [showComposeFontMenu, setShowComposeFontMenu] = React.useState(false);
  const [showComposeFontSizeMenu, setShowComposeFontSizeMenu] = React.useState(false);
  const [composeHistory, setComposeHistory] = React.useState<string[]>([""]);
  const [composeHistoryIndex, setComposeHistoryIndex] = React.useState(0);

  const [isBold, setIsBold] = React.useState(false);
  const [isItalic, setIsItalic] = React.useState(false);
  const [isUnderline, setIsUnderline] = React.useState(false);
  const [textAlign, setTextAlign] = React.useState<"left" | "center" | "right">("left");
  const [composeSendStatus, setComposeSendStatus] = React.useState<"idle" | "sending" | "sent">("idle");
  const [showScheduleMenu, setShowScheduleMenu] = React.useState(false);
  const [showColorPicker, setShowColorPicker] = React.useState(false);
  const [selectedTextColor, setSelectedTextColor] = React.useState("#203430");

  // CC & BCC States
  const [showCc, setShowCc] = React.useState(false);
  const [showBcc, setShowBcc] = React.useState(false);
  const [composeCc, setComposeCc] = React.useState<any[]>([]);
  const [composeBcc, setComposeBcc] = React.useState<any[]>([]);
  const [ccInput, setCcInput] = React.useState("");
  const [bccInput, setBccInput] = React.useState("");
  const [showCcSuggestions, setShowCcSuggestions] = React.useState(false);
  const [showBccSuggestions, setShowBccSuggestions] = React.useState(false);

  // Popover States
  const [showEmojiPicker, setShowEmojiPicker] = React.useState(false);
  const [showMoreOptions, setShowMoreOptions] = React.useState(false);
  const [showMoreFormatMenu, setShowMoreFormatMenu] = React.useState(false);
  const [showEditorSearch, setShowEditorSearch] = React.useState(false);
  const [editorSearchQuery, setEditorSearchQuery] = React.useState("");
  const [isHighPriority, setIsHighPriority] = React.useState(false);
  const [showFilterPopover, setShowFilterPopover] = React.useState(false);
  const [filterReadStatus, setFilterReadStatus] = React.useState<"all" | "unread" | "starred">("all");

  const [toasts, setToasts] = React.useState<Array<{ id: number, message: string }>>([]);
  const showToast = (message: string) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3500);
  };

  const composeFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const composeImageInputRef = React.useRef<HTMLInputElement | null>(null);

  const resetComposeModalState = () => {
    setComposeTo([]);
    setRecipientInput("");
    setShowRecipientSuggestions(false);
    setComposeSubject("");
    setComposeBody("");
    setComposeAttachments([]);
    setComposeCc([]);
    setComposeBcc([]);
    setCcInput("");
    setBccInput("");
    setShowCc(false);
    setShowBcc(false);
    setIsBold(false);
    setIsItalic(false);
    setIsUnderline(false);
    setTextAlign("left");
    setComposeFontFamily("Sans Serif");
    setComposeFontSize("Normal");
    setSelectedTextColor("#203430");
    setIsHighPriority(false);
    setComposeSendStatus("idle");
    setShowScheduleMenu(false);
    setShowEmojiPicker(false);
    setShowMoreOptions(false);
    setShowMoreFormatMenu(false);
    setShowComposeFontMenu(false);
    setShowComposeFontSizeMenu(false);
    setComposeHistory([""]);
    setComposeHistoryIndex(0);
  };

  const handleOpenNewMessage = () => {
    resetComposeModalState();
    setComposeModalMode("new");
    setIsComposeOpen(true);
  };

  const handleCloseComposeModal = (isDiscard = false) => {
    setIsComposeOpen(false);
    resetComposeModalState();
    if (isDiscard) {
      showToast("Draft discarded.");
    }
  };

  const handleComposeUndo = () => {
    if (composeHistoryIndex > 0) {
      const newIdx = composeHistoryIndex - 1;
      setComposeHistoryIndex(newIdx);
      setComposeBody(composeHistory[newIdx]);
      showToast("Undone");
    } else {
      showToast("Nothing to undo");
    }
  };

  const handleComposeRedo = () => {
    if (composeHistoryIndex < composeHistory.length - 1) {
      const newIdx = composeHistoryIndex + 1;
      setComposeHistoryIndex(newIdx);
      setComposeBody(composeHistory[newIdx]);
      showToast("Redone");
    } else {
      showToast("Nothing to redo");
    }
  };

  const handleComposeFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const fileList = Array.from(files).map((f: File, index) => {
      const sizeMB = (f.size / (1024 * 1024)).toFixed(1);
      const isImg = f.type.startsWith("image/");
      return {
        id: `custom-attach-${Date.now()}-${index}`,
        name: f.name,
        size: `${sizeMB} MB`,
        type: isImg ? "Image File" : "Attachment File",
        avatar: isImg ? URL.createObjectURL(f) : undefined
      };
    });
    setComposeAttachments(prev => [...prev, ...fileList]);
    showToast(`Added ${fileList.length} attachment(s)`);
  };

  const handleComposeImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const fileList = Array.from(files).map((f: File, index) => {
      const sizeMB = (f.size / (1024 * 1024)).toFixed(1);
      return {
        id: `custom-img-${Date.now()}-${index}`,
        name: f.name,
        size: `${sizeMB} MB`,
        type: "Image File",
        avatar: URL.createObjectURL(f)
      };
    });
    setComposeAttachments(prev => [...prev, ...fileList]);
    showToast(`Added ${fileList.length} image(s)`);
  };

  const availableCandidates = React.useMemo(() => {
    if (isApiMode) {
      return (recipientsQuery.data?.items ?? [])
        .filter((r) => !r.is_self)
        .map((r) => ({
          type: "individual",
          membershipId: r.membership_id,
          name: r.full_name,
          avatar:
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
          email: r.email,
        }));
    }
    return [
      { type: "individual", name: "Olivia Mason", avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80", email: "olivia.mason@company.com" },
      { type: "individual", name: "Ethan Ray", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80", email: "ethan.ray@company.com" },
      { type: "individual", name: "Mia Torres", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80", email: "mia.torres@company.com" },
      { type: "individual", name: "Lina Armand", avatar: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80", email: "lina.armand@company.com" },
      { type: "individual", name: "Daniel Cheung", avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80", email: "daniel.cheung@company.com" },
      { type: "individual", name: "Farah Nabila", avatar: "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80", email: "farah.nabila@company.com" },
      { type: "department", name: "Marketing Team", email: "marketing-list@company.com" },
      { type: "department", name: "HR Operations", email: "hr-list@company.com" },
      { type: "department", name: "Engineering Team", email: "engineering-list@company.com" },
      { type: "department", name: "Product Design", email: "design-list@company.com" },
    ];
  }, [isApiMode, recipientsQuery.data?.items]);

  const filteredSuggestions = availableCandidates.filter(c => {
    const alreadyAdded = composeTo.some(added => added.name?.toLowerCase() === c.name.toLowerCase());
    if (alreadyAdded) return false;
    if (!recipientInput) return true;
    return c.name.toLowerCase().includes(recipientInput.toLowerCase()) || 
           (c.email && c.email.toLowerCase().includes(recipientInput.toLowerCase()));
  });

  const handleSaveAsDraft = () => {
    if (!composeBody.trim() && !composeSubject.trim() && composeAttachments.length === 0) {
      showToast("Draft is empty, nothing to save.");
      return;
    }
    const newDraft = {
      id: Date.now(),
      sender: "Draft Correspondence",
      initials: "DR",
      label: "bg-[#F8C947]",
      tagName: "Admin Notes",
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: "Today",
      title: composeSubject || "(No Subject)",
      snippet: composeBody.substring(0, 70) + (composeBody.length > 70 ? "..." : ""),
      body: composeBody,
      category: "Drafts",
      starred: false,
      unread: false,
      attachments: [...composeAttachments]
    };
    setEmailsStore(prev => [newDraft, ...prev]);
    setIsComposeOpen(false);
    resetComposeModalState();
    showToast("Message saved as draft in Drafts folder.");
    window.dispatchEvent(new Event("db_updated"));
  };

  const handleComposeSend = async () => {
    if (composeTo.length === 0) {
      showToast("Please add at least one recipient.");
      return;
    }
    if (!composeBody.trim() && composeAttachments.length === 0) {
      showToast("Please write a message or add an attachment.");
      return;
    }
    setComposeSendStatus("sending");

    if (isApiMode && activeOrgId) {
      const ids = composeTo
        .map(
          (r) =>
            r.membershipId ||
            (recipientsQuery.data?.items ?? []).find(
              (cand) => cand.email === r.email || cand.full_name === r.name
            )?.membership_id
        )
        .filter(Boolean) as string[];
      if (ids.length === 0) {
        setComposeSendStatus("idle");
        showToast("Select valid workspace recipients.");
        return;
      }
      try {
        const res = await createInboxThread(activeOrgId, {
          subject: composeSubject.trim() || "(No Subject)",
          body: composeBody.trim() || "Attachment included.",
          recipient_membership_ids: ids,
        });
        if (user?.id) {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.orgScope(activeOrgId, user.id),
          });
        }
        setComposeSendStatus("sent");
        showToast("Message sent successfully!");
        setIsComposeOpen(false);
        resetComposeModalState();
        setCurrentCategory("Inbox");
        setActiveEmailId(res.id as unknown as number);
      } catch (err) {
        setComposeSendStatus("idle");
        showToast(err instanceof ApiError ? err.message : "Could not send message.");
      }
      return;
    }
    
    setTimeout(() => {
      // Build sent email
      const newSentMail = {
        id: Date.now(),
        sender: "Me (User)",
        initials: "ME",
        label: "bg-[#35BFA3]",
        tagName: "HR",
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: "Today",
        title: composeSubject || "(No Subject)",
        snippet: composeBody.substring(0, 70) + (composeBody.length > 70 ? "..." : ""),
        body: `To: ${composeTo.map(r => r.name).join(", ")}\n\n${composeBody}`,
        category: "Sent",
        starred: false,
        unread: false,
        attachments: [...composeAttachments]
      };
      
      setEmailsStore(prev => [newSentMail, ...prev]);
      setComposeSendStatus("sent");
      showToast("Message sent successfully!");
      
      setTimeout(() => {
        setIsComposeOpen(false);
        resetComposeModalState();
        setCurrentCategory("Sent");
        setActiveEmailId(newSentMail.id);
        window.dispatchEvent(new Event("db_updated"));
      }, 700);
    }, 900);
  };

  const [emailsStore, setEmailsStoreState] = React.useState<any[]>(() => {
    return isApiMode ? [] : getCollection<any[]>("db_emails", []);
  });

  const setEmailsStore = (update: any[] | ((prev: any[]) => any[])) => {
    if (typeof update === "function") {
      setEmailsStoreState((prev) => {
        const next = update(prev);
        if (!isApiMode) saveCollection("db_emails", next);
        return next;
      });
    } else {
      if (!isApiMode) saveCollection("db_emails", update);
      setEmailsStoreState(update);
    }
  };

  React.useEffect(() => {
    if (isApiMode) return;
    const handleDbUpdate = () => {
      setEmailsStoreState(getCollection<any[]>("db_emails", []));
    };
    window.addEventListener("storage", handleDbUpdate);
    window.addEventListener("db_updated", handleDbUpdate);
    return () => {
      window.removeEventListener("storage", handleDbUpdate);
      window.removeEventListener("db_updated", handleDbUpdate);
    };
  }, [isApiMode]);

  const handleSeedDemo = () => {
    const demoEmails = [
      { 
        id: 1,
        sender: "Olivia Mason", 
        avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        label: "bg-[#0E4D41]",
        tagName: "Leave Requests",
        time: "10:24 AM",
        title: "Leave Request Approval",
        snippet: "Hi, I'd like to follow up on my annual leave request for next month, from July 15 to July 1...",
        body: "Hi there,\n\nI'm following up on my annual leaves request for July 15th to July 19th. \n\nThe system shows my application as pending review, and I wanted to confirm if any further medical or personal documents are required from my end.\n\nLet me know if there are operational constraints during this sprint.\n\nThank you!\n\nBest regards,\nOlivia Mason",
        category: "Inbox",
        starred: false,
        unread: true,
        date: "19 Jun"
      },
      { 
        id: 2,
        sender: "Ethan Ray", 
        avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        label: "bg-[#F8C947]",
        tagName: "Admin Notes",
        time: "09:40 AM",
        title: "Updated Contact Info",
        snippet: "Just a quick heads-up that I've updated my emergency contact details on my profile. Kin...",
        body: "Hello Team,\n\nI'm writing to confirm that I've successfully updated my active address parameters and updated primary telephone verification details on my profile dashboard.\n\nEverything is set in case there are important internal messages needed.\n\nSincerely,\nEthan Ray",
        category: "Inbox",
        starred: true,
        unread: true,
        date: "19 Jun"
      },
      { 
        id: 3,
        sender: "Lina Armand", 
        avatar: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        label: "bg-[#0E4D41]",
        tagName: "Leave Requests",
        time: "04:59 PM",
        title: "Medical Leave Submission",
        snippet: "I've attached my doctor's note for the requested medical leave from June 20 to Jun...",
        body: "Hi HR,\n\nAttached is my medical clearance document following my clinic checkup yesterday. I am requesting medical excuse leaves for the dates from June 20 to June 24.\n\nThank you for assisting in stamping this approved!\n\nWarm regards,\nLina",
        category: "Inbox",
        starred: false,
        unread: false,
        date: "Yesterday"
      }
    ];
    setEmailsStore(demoEmails);
    setActiveEmailId(1);
    window.dispatchEvent(new Event("db_updated"));
  };

  const filteredEmails = emailsStore.filter(e => {
    const senderMatch = e.sender ? e.sender.toLowerCase() : "";
    const titleMatch = e.title ? e.title.toLowerCase() : "";
    const snippetMatch = e.snippet ? e.snippet.toLowerCase() : "";
    const query = search.toLowerCase();

    const matchesSearch = senderMatch.includes(query) || 
                          titleMatch.includes(query) ||
                          snippetMatch.includes(query);
    
    let matchesCategory = true;
    if (currentCategory === "Starred") {
       matchesCategory = !!e.starred;
    } else if (currentCategory === "Sent") {
       matchesCategory = e.category === "Sent";
    } else if (currentCategory === "Drafts") {
       matchesCategory = e.category === "Drafts";
    } else if (currentCategory === "Spam") {
       matchesCategory = e.category === "Spam";
    } else if (currentCategory === "Trash") {
       matchesCategory = e.category === "Trash";
    } else {
       matchesCategory = !e.category || e.category === "Inbox";
    }
    
    let matchesLabel = true;
    if (selectedLabel) {
       const labelColorMap: Record<string, string> = {
         "HR": "bg-[#35BFA3]",
         "Leave Requests": "bg-[#0E4D41]",
         "Interview": "bg-[#A4ACAB]",
         "Admin Notes": "bg-[#F8C947]"
       };
       matchesLabel = e.label === labelColorMap[selectedLabel];
    }

    let matchesReadStatus = true;
    if (filterReadStatus === "unread") matchesReadStatus = !!e.unread;
    if (filterReadStatus === "starred") matchesReadStatus = !!e.starred;
    
    return matchesSearch && matchesCategory && matchesLabel && matchesReadStatus;
  });

  const [activeEmailId, setActiveEmailId] = React.useState<any>(() =>
    isApiMode ? null : typeof window !== "undefined" && window.innerWidth >= 1024 ? 1 : null
  );

  const threadDetailQuery = useQuery({
    queryKey:
      apiEnabled && typeof activeEmailId === "string"
        ? queryKeys.inboxThreadDetail(activeOrgId!, user!.id, activeEmailId)
        : ["inbox-detail", "none"],
    queryFn: () => fetchInboxThreadDetail(activeOrgId!, String(activeEmailId)),
    enabled: Boolean(apiEnabled && typeof activeEmailId === "string"),
  });

  React.useEffect(() => {
    if (!isApiMode || !threadsQuery.data) return;
    const mapped = threadsQuery.data.items.map((t) => {
      const detail =
        threadDetailQuery.data && threadDetailQuery.data.id === t.id
          ? threadDetailQuery.data
          : null;
      const firstMsg = detail?.messages?.[0];
      const extraMsgs = (detail?.messages ?? []).slice(1);
      return {
        id: t.id,
        sender: firstMsg?.sender_name || "TeamHub Member",
        initials: (firstMsg?.sender_name || "TM").slice(0, 2).toUpperCase(),
        avatar:
          "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='32' fill='%23E4F2D3'/%3E%3Ccircle cx='32' cy='25' r='11' fill='%230E4D41'/%3E%3Cpath d='M14 54c3-10 11-15 18-15s15 5 18 15' fill='%230E4D41'/%3E%3C/svg%3E",
        label: "bg-[#35BFA3]",
        tagName: "TeamHub",
        time: new Date(t.last_message_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        title: t.subject,
        snippet: t.latest_snippet,
        body: firstMsg?.body || t.latest_snippet,
        category: "Inbox",
        starred: t.starred,
        unread: t.unread,
        date: new Date(t.last_message_at).toLocaleDateString(),
        replies: extraMsgs.map((m) => ({
          id: m.id,
          sender: m.sender_name,
          time: new Date(m.created_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          date: new Date(m.created_at).toLocaleDateString(),
          text: m.body,
        })),
      };
    });
    setEmailsStoreState(mapped);
    if (mapped.length > 0 && !activeEmailId && typeof window !== "undefined" && window.innerWidth >= 1024) {
      setActiveEmailId(mapped[0].id);
    }
  }, [isApiMode, threadsQuery.data, threadDetailQuery.data]);

  React.useEffect(() => {
    if (!isApiMode || !activeOrgId || typeof activeEmailId !== "string") return;
    const current = emailsStore.find((e) => e.id === activeEmailId);
    if (current?.unread) {
      void markInboxThreadRead(activeOrgId, activeEmailId).then(() => {
        if (user?.id) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.inboxThreads(activeOrgId, user.id),
          });
          void queryClient.invalidateQueries({
            queryKey: queryKeys.notifications(activeOrgId, user.id),
          });
        }
      });
    }
  }, [isApiMode, activeOrgId, activeEmailId, emailsStore, user?.id, queryClient]);
  const activeEmail =
    activeEmailId !== null
      ? filteredEmails.find(e => e.id === activeEmailId) || null
      : null;

  // Detail View & Inline Reply States
  const replyInputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const replyFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const replyImageInputRef = React.useRef<HTMLInputElement | null>(null);
  const replySectionRef = React.useRef<HTMLDivElement | null>(null);

  const [showDetailMoreMenu, setShowDetailMoreMenu] = React.useState(false);
  const [showReplyCc, setShowReplyCc] = React.useState(false);
  const [showReplyBcc, setShowReplyBcc] = React.useState(false);
  const [replyCc, setReplyCc] = React.useState<string[]>([]);
  const [replyBcc, setReplyBcc] = React.useState<string[]>([]);
  const [replyCcInput, setReplyCcInput] = React.useState("");
  const [replyBccInput, setReplyBccInput] = React.useState("");
  const [replyAttachments, setReplyAttachments] = React.useState<any[]>([]);
  const [replySendStatus, setReplySendStatus] = React.useState<"idle" | "sending" | "sent">("idle");
  const [showReplyScheduleMenu, setShowReplyScheduleMenu] = React.useState(false);
  const [showReplyEmojiPicker, setShowReplyEmojiPicker] = React.useState(false);
  const [showReplyMoreFormat, setShowReplyMoreFormat] = React.useState(false);
  const [showReplyFontMenu, setShowReplyFontMenu] = React.useState(false);
  const [showReplyFontSizeMenu, setShowReplyFontSizeMenu] = React.useState(false);
  const [replyFontFamily, setReplyFontFamily] = React.useState("Sans Serif");
  const [replyFontSize, setReplyFontSize] = React.useState("Normal");
  const [isReplyBold, setIsReplyBold] = React.useState(false);
  const [isReplyItalic, setIsReplyItalic] = React.useState(false);
  const [isReplyUnderline, setIsReplyUnderline] = React.useState(false);
  const [replyTextAlign, setReplyTextAlign] = React.useState<"left" | "center" | "right">("left");
  const [replyHistory, setReplyHistory] = React.useState<string[]>([""]);
  const [replyHistoryIndex, setReplyHistoryIndex] = React.useState(0);

  const unreadInboxCount = emailsStore.filter(e => (!e.category || e.category === "Inbox") && e.unread).length;
  const starredCount = emailsStore.filter(e => e.starred).length;
  const sentCount = emailsStore.filter(e => e.category === "Sent").length;
  const draftsCount = emailsStore.filter(e => e.category === "Drafts").length;
  const spamCount = emailsStore.filter(e => e.category === "Spam").length;

  const dynamicInboxCategories = [
    { icon: InboxIcon, label: "Inbox", count: unreadInboxCount },
    { icon: Star, label: "Starred", count: starredCount },
    { icon: Send, label: "Sent", count: sentCount },
    { icon: FileText, label: "Drafts", count: draftsCount },
    { icon: AlertOctagon, label: "Spam", count: spamCount },
    { icon: Trash2, label: "Trash" },
  ];

  const handleReplyClick = () => {
    if (!activeEmail) return;
    replySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setTimeout(() => {
      replyInputRef.current?.focus();
    }, 150);
    showToast(`Replying to ${activeEmail.sender}`);
  };

  const handleForwardClick = () => {
    if (!activeEmail) return;
    resetComposeModalState();
    setComposeModalMode("forward");
    setComposeSubject(`Fwd: ${activeEmail.title.replace(/^Fwd:\s*/i, "")}`);
    setComposeTo([]);
    const senderEmail = `${activeEmail.sender?.toLowerCase().replace(/\s+/g, ".")}@company.com`;
    const forwardedText = `\n\n---------- Forwarded message ---------\nFrom: ${activeEmail.sender} <${senderEmail}>\nDate: ${activeEmail.date || "Today"}, ${activeEmail.time}\nSubject: ${activeEmail.title}\nTo: Me\n\n${activeEmail.body || activeEmail.snippet}`;
    setComposeBody(forwardedText);
    setComposeHistory([forwardedText]);
    setComposeHistoryIndex(0);
    if (activeEmail.attachments && activeEmail.attachments.length > 0) {
      setComposeAttachments([...activeEmail.attachments]);
    }
    setIsComposeOpen(true);
    showToast("Forwarding message: select recipient(s)");
  };

  const handleArchiveEmail = () => {
    if (!activeEmail) return;
    setEmailsStore(prev => prev.map(m => m.id === activeEmail.id ? { ...m, category: "Archive" } : m));
    showToast("Conversation archived");
    window.dispatchEvent(new Event("db_updated"));
    const remaining = filteredEmails.filter(e => e.id !== activeEmail.id);
    setActiveEmailId(remaining.length > 0 ? remaining[0].id : null);
  };

  const handleDeleteEmail = () => {
    if (!activeEmail) return;
    if (activeEmail.category === "Trash") {
      setEmailsStore(prev => prev.filter(m => m.id !== activeEmail.id));
      showToast("Message permanently deleted");
    } else {
      setEmailsStore(prev => prev.map(m => m.id === activeEmail.id ? { ...m, category: "Trash" } : m));
      showToast("Message moved to Trash");
    }
    window.dispatchEvent(new Event("db_updated"));
    const remaining = filteredEmails.filter(e => e.id !== activeEmail.id);
    setActiveEmailId(remaining.length > 0 ? remaining[0].id : null);
  };

  const handlePrintEmail = () => {
    if (!activeEmail) return;
    showToast("Preparing document for printing...");
    setTimeout(() => {
      window.print();
    }, 300);
  };

  const handleExportText = () => {
    if (!activeEmail) return;
    const senderEmail = `${activeEmail.sender?.toLowerCase().replace(/\s+/g, ".")}@company.com`;
    const content = `Subject: ${activeEmail.title}\nFrom: ${activeEmail.sender} <${senderEmail}>\nDate: ${activeEmail.date || "Today"} at ${activeEmail.time}\nCategory: ${activeEmail.category || "Inbox"}\n\n${activeEmail.body || activeEmail.snippet}${
      activeEmail.replies && activeEmail.replies.length > 0
        ? `\n\n--- Responses (${activeEmail.replies.length}) ---\n` +
          activeEmail.replies.map((r: any) => `\n[${r.sender} - ${r.date || "Today"} ${r.time}]\n${r.text}\n`).join("")
        : ""
    }`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(activeEmail.title || "email").replace(/[^a-zA-Z0-9]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("Email exported as text file");
    setShowDetailMoreMenu(false);
  };

  const handleExpandReplyToCompose = () => {
    if (!activeEmail) return;
    resetComposeModalState();
    setComposeModalMode("reply");
    setComposeTo([{
      type: "individual",
      name: activeEmail.sender,
      email: `${activeEmail.sender?.toLowerCase().replace(/\s+/g, ".")}@company.com`,
      avatar: activeEmail.avatar
    }]);
    if (showReplyCc && replyCc.length > 0) {
      setShowCc(true);
      setComposeCc(replyCc.map(c => typeof c === 'string' ? { name: c } : c));
    }
    if (showReplyBcc && replyBcc.length > 0) {
      setShowBcc(true);
      setComposeBcc(replyBcc.map(b => typeof b === 'string' ? { name: b } : b));
    }
    setComposeSubject(activeEmail.title.startsWith("Re:") ? activeEmail.title : `Re: ${activeEmail.title}`);
    setComposeBody(replyText || "");
    setComposeHistory([replyText || ""]);
    setComposeHistoryIndex(0);
    if (replyAttachments.length > 0) {
      setComposeAttachments([...replyAttachments]);
    }
    setIsBold(isReplyBold);
    setIsItalic(isReplyItalic);
    setIsUnderline(isReplyUnderline);
    setTextAlign(replyTextAlign);
    setComposeFontFamily(replyFontFamily);
    setComposeFontSize(replyFontSize);
    setIsComposeOpen(true);
    showToast("Expanded reply into composer modal");
  };

  const handleReplyFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const fileList = Array.from(files).map((f: File, index) => {
      const sizeMB = (f.size / (1024 * 1024)).toFixed(1);
      const isImg = f.type.startsWith("image/");
      return {
        id: `reply-attach-${Date.now()}-${index}`,
        name: f.name,
        size: `${sizeMB} MB`,
        type: isImg ? "Image File" : "Attachment File",
        avatar: isImg ? URL.createObjectURL(f) : undefined
      };
    });
    setReplyAttachments(prev => [...prev, ...fileList]);
    showToast(`Added ${fileList.length} attachment(s) to response`);
  };

  const handleReplyUndo = () => {
    if (replyHistoryIndex > 0) {
      const newIndex = replyHistoryIndex - 1;
      setReplyHistoryIndex(newIndex);
      setReplyText(replyHistory[newIndex]);
      showToast("Undone");
    } else {
      showToast("Nothing to undo");
    }
  };

  const handleReplyRedo = () => {
    if (replyHistoryIndex < replyHistory.length - 1) {
      const newIndex = replyHistoryIndex + 1;
      setReplyHistoryIndex(newIndex);
      setReplyText(replyHistory[newIndex]);
      showToast("Redone");
    } else {
      showToast("Nothing to redo");
    }
  };

  const handleSendMessage = async () => {
    if (!replyText.trim() && replyAttachments.length === 0) {
      showToast("Please enter a response before sending.");
      return;
    }
    if (!activeEmail) return;

    setReplySendStatus("sending");

    if (isApiMode && activeOrgId) {
      try {
        await replyInboxThread(activeOrgId, String(activeEmail.id), replyText.trim());
        if (user?.id) {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.orgScope(activeOrgId, user.id),
          });
        }
        setReplySendStatus("sent");
        setReplyText("");
        setReplyAttachments([]);
        showToast("Reply sent!");
      } catch (err) {
        setReplySendStatus("idle");
        showToast(err instanceof ApiError ? err.message : "Could not send reply.");
      }
      return;
    }

    setTimeout(() => {
      const newReply = {
        id: Date.now(),
        sender: "Me (You)",
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: "Today",
        text: replyText,
        attachments: [...replyAttachments]
      };

      const updatedStore = emailsStore.map(mail => {
        if (mail.id === activeEmail.id) {
          const currentReplies = mail.replies || [];
          return {
            ...mail,
            replies: [...currentReplies, newReply]
          };
        }
        return mail;
      });

      const sentMailRecord = {
        id: Date.now() + 1,
        sender: "Me (You)",
        initials: "ME",
        label: activeEmail.label || "bg-[#35BFA3]",
        tagName: activeEmail.tagName || "HR",
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: "Today",
        title: activeEmail.title.startsWith("Re:") ? activeEmail.title : `Re: ${activeEmail.title}`,
        snippet: replyText.substring(0, 70) + (replyText.length > 70 ? "..." : ""),
        body: replyText,
        category: "Sent",
        starred: false,
        unread: false,
        attachments: [...replyAttachments]
      };

      setEmailsStore([sentMailRecord, ...updatedStore]);
      setReplySendStatus("sent");
      showToast(`Reply sent to ${activeEmail.sender}!`);
      window.dispatchEvent(new Event("db_updated"));

      setTimeout(() => {
        setReplyText("");
        setReplyAttachments([]);
        setReplySendStatus("idle");
        setShowReplyCc(false);
        setShowReplyBcc(false);
        setReplyCc([]);
        setReplyBcc([]);
      }, 700);
    }, 900);
  };

  return (
    <AppLayout 
      title="Inbox" 
      breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Inbox" }]}
    >
      <div className="flex flex-col lg:flex-row gap-3 sm:gap-5 lg:h-[calc(100vh-140px)] lg:min-h-[780px] pb-2 lg:pb-0">
        {/* Mobile Mailbox Switcher (hidden while reading a thread so detail view gets full space) */}
        {!activeEmail && (
          <div className="lg:hidden bg-white rounded-2xl border border-[#EBECEB] p-1.5 shadow-2xs shrink-0">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {dynamicInboxCategories.map(cat => {
                const isActive = cat.label === currentCategory && !selectedLabel;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => {
                      setCurrentCategory(cat.label);
                      setSelectedLabel(null);
                      setActiveEmailId(null);
                    }}
                    className={cn(
                      "h-9 px-3 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors cursor-pointer",
                      isActive
                        ? "bg-[#0E4D41] text-white shadow-2xs"
                        : "text-[#5E706C] hover:bg-[#F7F9F8] hover:text-[#203430]"
                    )}
                  >
                    <cat.icon className={cn("h-3.5 w-3.5 shrink-0", isActive ? "text-white" : "text-[#63716E]")} />
                    <span>{cat.label}</span>
                    {!!cat.count && (
                      <span
                        className={cn(
                          "text-[10.5px] font-bold tabular-nums",
                          isActive ? "text-[#E4F2D3]" : "text-[#0E4D41]"
                        )}
                      >
                        ({cat.count})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Page Internal Sidebar */}
        <div
          className={cn(
            "hidden lg:flex flex-col gap-3 transition-all duration-300 ease-in-out shrink-0 bg-white rounded-[16px] border border-[#EBECEB] shadow-2xs p-3",
            isSidebarCollapsed ? "w-[72px]" : "w-[210px]"
          )}
        >
           <div className="flex items-center justify-between px-1 py-0.5">
             {!isSidebarCollapsed && (
               <span className="text-[10px] font-black text-[#63716E] uppercase tracking-[0.07em]">Mailboxes</span>
             )}
             <button
               type="button"
               onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
               className={cn(
                 "h-7 w-7 flex items-center justify-center rounded-[8px] bg-white border border-[#E5E6E6] text-[#63716E] hover:bg-[#F7F7F7] hover:text-[#203430] transition-all cursor-pointer",
                 isSidebarCollapsed && "mx-auto"
               )}
               title={isSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
             >
               {isSidebarCollapsed ? <PanelLeftOpen className="h-4 w-4 text-[#35BFA3]" /> : <PanelLeftClose className="h-4 w-4" />}
             </button>
           </div>

           <button 
             onClick={handleOpenNewMessage}
             className={cn(
               "h-10 rounded-xl flex items-center justify-center text-white text-xs font-bold bg-[#35BFA3] hover:bg-[#28C2A9] transition-colors shadow-2xs overflow-hidden cursor-pointer",
               isSidebarCollapsed ? "w-10 self-center p-0" : "w-full gap-2 px-3.5"
             )}
             title={isSidebarCollapsed ? "New Message" : undefined}
           >
              <Plus className="h-4 w-4 shrink-0" /> 
              {!isSidebarCollapsed && <span className="truncate">New Message</span>}
           </button>

           <div className="space-y-0.5">
              {dynamicInboxCategories.map(cat => {
                 const isActive = cat.label === currentCategory && !selectedLabel;
                 return (
                    <button 
                     key={cat.label} 
                     onClick={() => {
                       setCurrentCategory(cat.label);
                       setSelectedLabel(null);
                     }}
                     title={isSidebarCollapsed ? `${cat.label}${cat.count ? ` (${cat.count})` : ''}` : undefined}
                     className={cn(
                       "h-10 flex items-center gap-2.5 rounded-xl transition-all group text-left relative cursor-pointer",
                       isSidebarCollapsed ? "w-10 justify-center px-0 mx-auto" : "w-full px-3",
                       isActive
                         ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                         : "text-[#63716E] hover:bg-[#F8FCF3] hover:text-[#203430]"
                     )}
                    >
                       <cat.icon className={cn("h-4.5 w-4.5 transition-colors shrink-0", isActive ? "text-[#006B5F]" : "text-[#63716E] group-hover:text-[#203430]")} />
                       {!isSidebarCollapsed && (
                         <>
                           <span className="text-[13px] font-medium flex-1 truncate">{cat.label}</span>
                           {!!cat.count && (
                             <div className={cn("h-5 min-w-[20px] px-1 rounded-full flex items-center justify-center shrink-0 tabular-nums", isActive ? "bg-white text-[#0E4D41]" : "bg-[#F7F7F7] border border-[#E5E6E6]")}>
                                <span className={cn("text-[10px] font-bold", isActive ? "text-[#0E4D41]" : "text-[#63716E]")}>{cat.count}</span>
                             </div>
                           )}
                         </>
                       )}
                       {isSidebarCollapsed && !!cat.count && (
                         <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 bg-[#35BFA3] text-white text-[10px] font-bold tabular-nums rounded-full flex items-center justify-center border-2 border-white">
                           {cat.count}
                         </span>
                       )}
                    </button>
                 );
              })}
           </div>

           <div className={cn("pt-3 mt-auto border-t border-[#E5E6E6]", isSidebarCollapsed && "flex flex-col items-center")}>
              {!isSidebarCollapsed ? (
                <h4 className="text-[10px] font-black text-[#63716E] uppercase tracking-[0.07em] mb-2 px-1">Labels</h4>
              ) : (
                <div className="h-px w-8 bg-[#E5E6E6] mb-3" />
              )}
              <div className="space-y-0.5 w-full">
                 {labels.map(l => {
                    const isActive = selectedLabel === l.label;
                    return (
                       <button 
                         key={l.label} 
                         onClick={() => {
                           setSelectedLabel(isActive ? null : l.label);
                         }}
                         title={isSidebarCollapsed ? l.label : undefined}
                         className={cn(
                           "h-10 flex items-center gap-2.5 rounded-xl group transition-all text-left cursor-pointer",
                           isSidebarCollapsed ? "w-10 justify-center px-0 mx-auto" : "w-full px-3",
                           isActive ? "bg-[#E4F2D3] font-bold" : "hover:bg-[#F8FCF3]"
                         )}
                       >
                          <Tag className={cn("h-4 w-4 fill-current shrink-0", l.color.replace('bg-', 'text-'))} />
                          {!isSidebarCollapsed && (
                            <span className={cn("text-[13px] font-medium truncate flex-1", isActive ? "text-[#0E4D41]" : "text-[#63716E] group-hover:text-[#203430]")}>{l.label}</span>
                          )}
                       </button>
                    );
                 })}
              </div>
           </div>
        </div>

        {/* Email List Column */}
        <Card className={cn(
          "w-full lg:flex-1 lg:w-[385px] lg:min-w-[320px] min-w-0 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex-col p-3.5 sm:p-4 gap-3 sm:gap-4 min-h-[280px] lg:min-h-0",
          activeEmail ? "hidden lg:flex" : "flex"
        )}>
            <div className="flex gap-2">
              <div className="relative flex-1 min-w-0">
                 <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 sm:h-5 sm:w-5 text-[#63716E]" />
                 <input 
                  type="text" 
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search messages..." 
                  className="w-full h-10 pl-9 sm:pl-10 pr-3 sm:pr-4 bg-[#F7F9F8] border border-[#EBECEB] rounded-xl outline-none text-[12.5px] sm:text-[13px] text-[#203430] placeholder:text-[#8E9B98] focus:bg-white focus:border-[#0E4D41]/50 transition-all"
                 />
              </div>

              {/* Filter Button & Anchor */}
              <div className="relative shrink-0">
                <button 
                  type="button"
                  onClick={() => setShowFilterPopover(!showFilterPopover)}
                  className={cn(
                    "h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-[8px] transition-all cursor-pointer border shadow-2xs",
                    showFilterPopover || filterReadStatus !== "all" || selectedLabel
                      ? "bg-[#E4F2D3] border-[#D8ECBE] text-[#0E4D41]"
                      : "bg-white border-[#E5E6E6] text-[#203430] hover:bg-[#F7F7F7]"
                  )}
                  title="Filter Messages"
                >
                   <SlidersHorizontal className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                </button>

                {/* Premium Filter Popover */}
                {showFilterPopover && (
                  <>
                    <div 
                      className="fixed inset-0 z-30 bg-transparent cursor-default" 
                      onClick={() => setShowFilterPopover(false)} 
                    />
                    <div className="absolute right-0 top-full mt-2.5 z-40 w-72 sm:w-76 max-w-[calc(100vw-32px)] bg-white border border-[#bbc9c5]/50 rounded-2xl shadow-2xl shadow-[#203430]/15 p-4 space-y-4 animate-in fade-in zoom-in-95 duration-150">
                      {/* Anchored Caret / Arrow */}
                      <div className="absolute -top-1.5 right-3.5 w-3 h-3 bg-white border-t border-l border-[#bbc9c5]/50 rotate-45 rounded-[2px]" />

                      {/* Header */}
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-[#F7F9F8] border border-[#DCE2E0] flex items-center justify-center text-[#0E4D41]">
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          </div>
                          <span className="text-xs font-bold text-[#203430]">
                            Filter Messages
                          </span>
                          {(filterReadStatus !== "all" || selectedLabel) && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41]">
                              Active
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowFilterPopover(false)}
                          className="h-6 w-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors border-none bg-transparent cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Status Filter: Segmented Control */}
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider block">
                          Message Status
                        </label>
                        <div className="bg-[#F4F6F5] p-1 rounded-xl grid grid-cols-3 gap-1">
                          {[
                            { id: "all", label: "All" },
                            { id: "unread", label: "Unread" },
                            { id: "starred", label: "Starred" }
                          ].map((st) => {
                            const isSelected = filterReadStatus === st.id;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => setFilterReadStatus(st.id as any)}
                                className={cn(
                                  "py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer border-none transition-all text-center",
                                  isSelected
                                    ? "bg-white text-[#203430] font-bold shadow-xs"
                                    : "text-[#63716E] hover:text-[#203430]"
                                )}
                              >
                                {st.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Tag / Label Filter: Elegant Wrapped Chips */}
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider block">
                          Tag / Label
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedLabel(null)}
                            className={cn(
                              "px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer border transition-all flex items-center gap-1.5",
                              !selectedLabel
                                ? "bg-[#F4F8F6] border-[#0E4D41] text-[#0E4D41] font-bold shadow-xs"
                                : "bg-white border-slate-200 text-[#63716E] hover:border-[#bbc9c5] hover:text-[#203430]"
                            )}
                          >
                            All Labels
                          </button>
                          {labels.map((lbl) => {
                            const isSelected = selectedLabel === lbl.label;
                            return (
                              <button
                                key={lbl.label}
                                type="button"
                                onClick={() => setSelectedLabel(isSelected ? null : lbl.label)}
                                className={cn(
                                  "px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer border transition-all flex items-center gap-1.5",
                                  isSelected
                                    ? "bg-[#F4F8F6] border-[#0E4D41] text-[#0E4D41] font-bold shadow-xs"
                                    : "bg-white border-slate-200 text-[#63716E] hover:border-[#bbc9c5] hover:text-[#203430]"
                                )}
                              >
                                <span className={cn("w-2 h-2 rounded-full shrink-0", lbl.color)} />
                                <span>{lbl.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="border-t border-slate-100 pt-3 flex justify-between items-center">
                        <button
                          type="button"
                          onClick={() => {
                            setSearch("");
                            setSelectedLabel(null);
                            setFilterReadStatus("all");
                            showToast("Filters reset to default");
                          }}
                          className="text-xs font-semibold text-[#63716E] hover:text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                        >
                          Reset Filters
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowFilterPopover(false);
                            showToast("Filters applied");
                          }}
                          className="h-9 px-4 rounded-xl bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-xs font-bold shadow-2xs cursor-pointer transition-colors"
                        >
                          Apply Filters
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {(selectedLabel || filterReadStatus !== "all") && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F7F9F8] border border-[#EBECEB] text-[11.5px]">
                <span className="text-[#4B5855] truncate">
                  Filtered by{" "}
                  <strong className="text-[#0E4D41]">
                    {[
                      filterReadStatus !== "all" ? (filterReadStatus === "unread" ? "Unread" : "Starred") : null,
                      selectedLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLabel(null);
                    setFilterReadStatus("all");
                  }}
                  className="text-[11px] font-semibold text-[#0E4D41] hover:underline shrink-0 cursor-pointer bg-transparent border-none"
                >
                  Clear
                </button>
              </div>
            )}

           <div className="flex-1 overflow-y-auto divide-y divide-[#EEF2EF] lg:divide-y-0 lg:space-y-0.5 lg:pr-2 custom-scrollbar">
              {filteredEmails.length === 0 ? (
                <div className="py-10 px-4 text-center flex flex-col items-center justify-center h-full gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#EFF6EA] border border-[#D4E6D8] text-[#0E4D41] flex items-center justify-center">
                    <InboxIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-[14px] font-bold text-[#203430]">
                      {emailsStore.length === 0 ? "Your inbox is empty" : `No messages in ${currentCategory}`}
                    </h4>
                    <p className="text-[12px] text-[#63716E] max-w-[250px] mt-1 leading-relaxed mx-auto">
                      {emailsStore.length === 0 
                        ? "Start a new conversation with a teammate or load sample messages to preview."
                        : "No messages match your search or active filters."}
                    </p>
                  </div>
                  {(search || selectedLabel || filterReadStatus !== "all" || currentCategory !== "Inbox") ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setSelectedLabel(null);
                        setFilterReadStatus("all");
                        setCurrentCategory("Inbox");
                      }}
                      className="h-9 px-4 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold shadow-2xs cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  ) : emailsStore.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleOpenNewMessage}
                        className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Compose Message</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSeedDemo}
                        className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold cursor-pointer"
                      >
                        Load Sample Emails
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                filteredEmails.map(e => (
                   <div
                    key={e.id}
                    className={cn(
                      "w-full py-3.5 px-2.5 sm:p-4 flex gap-3 sm:gap-4 rounded-xl lg:rounded-[12px] transition-all text-left relative border border-transparent",
                      e.id === activeEmailId
                        ? "bg-[#F8FCF3] border-[#E4F2D3]"
                        : e.unread
                          ? "bg-[#F9FCF8] hover:bg-[#F4F9F3] border-l-[3px] border-l-[#0E4D41]"
                          : "bg-white hover:bg-[#F8FCF3]"
                    )}
                   >
                      <button
                        type="button"
                        aria-label={`Open message from ${e.sender}: ${e.title}`}
                        onClick={() => {
                          setActiveEmailId(e.id);
                          if (e.unread) {
                            setEmailsStore(emailsStore.map(mail =>
                              mail.id === e.id ? { ...mail, unread: false } : mail
                            ));
                            window.dispatchEvent(new Event("db_updated"));
                          }
                        }}
                        className="absolute inset-0 rounded-[inherit] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]"
                      />
                      {e.avatar ? (
                        <img src={e.avatar} alt={e.sender || "Sender avatar"} className="h-10 w-10 rounded-full object-cover shrink-0 pointer-events-none relative ring-1 ring-black/5" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="h-10 w-10 rounded-full bg-[#EFF6EA] border border-[#D4E6D8] flex items-center justify-center shrink-0 text-[#0E4D41] text-[12px] font-bold pointer-events-none relative">
                           {e.initials || (e.sender ? e.sender.substring(0, 2).toUpperCase() : "EM")}
                        </div>
                      )}
                      <div className="flex-1 min-w-0 space-y-1 pointer-events-none relative">
                         <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                               <span className={cn("text-[13.5px] sm:text-[14px] truncate text-[#203430]", e.unread ? "font-bold" : "font-semibold")}>
                                 {e.sender}
                               </span>
                               {e.unread && (
                                 <span className="text-[10px] font-semibold text-[#0E4D41] shrink-0">
                                   · Unread
                                 </span>
                               )}
                            </div>
                            <span className="text-[11px] text-[#63716E] shrink-0 font-medium tabular-nums">{e.time}</span>
                         </div>
                         <div className="flex items-center justify-between gap-2">
                           <h4 className={cn("text-[13px] leading-snug text-[#203430] truncate", e.unread ? "font-bold" : "font-medium")}>
                             {e.title}
                           </h4>
                           {e.tagName && (
                             <span className="text-[10.5px] font-medium text-[#5E706C] shrink-0 hidden sm:inline">
                               {e.tagName}
                             </span>
                           )}
                         </div>
                         <div className="flex items-end gap-2">
                            <div className="flex-1 min-w-0 space-y-1">
                              <p className="text-[12px] text-[#63716E] line-clamp-2 leading-[1.35]">{e.snippet}</p>
                              {e.tagName && (
                                <p className="sm:hidden text-[10.5px] font-medium text-[#5E706C]">
                                  {[e.tagName, e.date].filter(Boolean).join(" · ")}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              aria-label={e.starred ? `Unstar ${e.title}` : `Star ${e.title}`}
                              onClick={(evt) => {
                                evt.stopPropagation();
                                setEmailsStore(emailsStore.map(mail =>
                                  mail.id === e.id ? { ...mail, starred: !mail.starred } : mail
                                ));
                                window.dispatchEvent(new Event("db_updated"));
                              }}
                              className="relative z-10 pointer-events-auto h-8 w-8 flex items-center justify-center hover:bg-[#EFF6EA] rounded-lg shrink-0 text-[#8E9B98] hover:text-[#0E4D41] cursor-pointer"
                            >
                              <Star className={cn("h-4 w-4", e.starred ? "fill-[#0E4D41] text-[#0E4D41]" : "text-[#8E9B98]")} />
                            </button>
                         </div>
                      </div>
                   </div>
                ))
              )}
           </div>
        </Card>

        {/* Email Detail View Column */}
        <div className={cn(
          "w-full lg:flex-[1.5] lg:w-[543px] bg-white rounded-[16px] border border-[#EBECEB] shadow-2xs flex-col p-3 sm:p-4 min-w-0",
          activeEmail ? "flex" : "hidden lg:flex"
        )}>
           {!activeEmail ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-[#F8FCF3] border border-[#EBECEB] rounded-[16px]">
                 <div className="w-12 h-12 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center mb-3">
                   <FileText className="h-6 w-6" />
                 </div>
                 <h3 className="text-[14px] font-bold text-[#203430]">No Message Selected</h3>
                 <p className="text-[12px] text-[#63716E] max-w-[260px] mt-1.5 leading-relaxed mx-auto">
                    Pick a message from the list to read the thread, check attachments, and reply.
                 </p>
              </div>
           ) : (
             <>
               {/* Detail Header */}
               <div className="bg-[#F7F9F8] border border-[#EBECEB] rounded-xl p-1.5 sm:p-2 flex items-center justify-between gap-2 mb-3 sm:mb-4 relative">
                  <div className="flex items-center gap-1 min-w-0">
                     <button 
                       type="button"
                       onClick={() => setActiveEmailId(null)}
                       className="h-8 lg:h-7 px-2.5 lg:px-0 lg:w-7 flex items-center justify-center gap-1 text-[#0E4D41] lg:text-[#63716E] hover:text-[#203430] rounded-lg bg-white border border-[#DCE2E0] lg:border-none lg:bg-transparent hover:bg-white transition-colors font-semibold text-[12px] lg:font-normal shadow-2xs lg:shadow-none shrink-0"
                       title="Back to email list / Deselect"
                     >
                        <ArrowLeft className="h-4 w-4" />
                        <span className="lg:hidden">Inbox</span>
                     </button>
                     <button 
                       type="button"
                       onClick={handleArchiveEmail}
                       className="h-8 w-8 sm:h-7 sm:w-7 flex items-center justify-center text-[#63716E] hover:text-[#203430] rounded-lg hover:bg-white transition-colors"
                       title="Archive conversation"
                     >
                        <Archive className="h-4 w-4" />
                     </button>
                     <button 
                       type="button"
                       onClick={handleDeleteEmail}
                       className="h-8 w-8 sm:h-7 sm:w-7 flex items-center justify-center text-[#63716E] hover:text-[#203430] rounded-lg hover:bg-white transition-colors"
                       title="Move to Trash"
                     >
                        <Trash2 className="h-4 w-4" />
                     </button>
                     <button 
                       type="button"
                       onClick={handlePrintEmail}
                       className="hidden sm:flex h-7 w-7 items-center justify-center text-[#63716E] hover:text-[#203430] rounded-lg hover:bg-white transition-colors"
                       title="Print conversation"
                     >
                        <Printer className="h-4 w-4" />
                     </button>
                     <CardActionMenu
                       open={showDetailMoreMenu}
                       onOpenChange={setShowDetailMoreMenu}
                       title="Message Actions"
                       subtitle={activeEmail.title}
                       desktopAlign="left"
                       desktopMenuWidthClass="w-52"
                       triggerClassName={cn(
                         "h-7 w-7 flex items-center justify-center text-[#63716E] hover:text-[#203430] rounded-lg hover:bg-white p-0",
                         showDetailMoreMenu && "bg-white text-[#203430] shadow-xs"
                       )}
                       iconClassName="h-4 w-4 text-[#63716E]"
                       actions={[
                         {
                           label: "Mark as unread",
                           icon: <FileText className="h-3.5 w-3.5" />,
                           onClick: () => {
                             setEmailsStore(prev => prev.map(m => m.id === activeEmail.id ? { ...m, unread: true } : m));
                             showToast("Marked as unread");
                             setActiveEmailId(null);
                           },
                         },
                         {
                           label: activeEmail.starred ? "Unstar conversation" : "Star conversation",
                           icon: <Star className={cn("h-3.5 w-3.5", activeEmail.starred ? "text-[#F8C947] fill-[#F8C947]" : "")} />,
                           onClick: () => {
                             setEmailsStore(prev => prev.map(m => m.id === activeEmail.id ? { ...m, starred: !m.starred } : m));
                             showToast(activeEmail.starred ? "Removed from Starred" : "Starred conversation");
                           },
                         },
                         {
                           label: "Report as Spam",
                           icon: <AlertOctagon className="h-3.5 w-3.5" />,
                           tone: "danger",
                           onClick: () => {
                             setEmailsStore(prev => prev.map(m => m.id === activeEmail.id ? { ...m, category: "Spam" } : m));
                             showToast("Reported and moved to Spam");
                             const remaining = filteredEmails.filter(e => e.id !== activeEmail.id);
                             setActiveEmailId(remaining.length > 0 ? remaining[0].id : null);
                           },
                         },
                         ...labels.map((l) => ({
                           label: `Label: ${l.label}`,
                           icon: <span className={cn("h-2.5 w-2.5 rounded-full inline-block", l.color)} />,
                           onClick: () => {
                             setEmailsStore(prev => prev.map(m => m.id === activeEmail.id ? { ...m, label: l.color, tagName: l.label } : m));
                             showToast(`Label set to "${l.label}"`);
                           },
                         })),
                         {
                           label: "Export as Text (.txt)",
                           icon: <FileDown className="h-3.5 w-3.5" />,
                           onClick: handleExportText,
                         },
                         {
                           label: "Copy Subject",
                           icon: <Copy className="h-3.5 w-3.5" />,
                           onClick: () => {
                             navigator.clipboard.writeText(activeEmail.title);
                             showToast("Subject copied to clipboard");
                           },
                         },
                       ]}
                     />
                  </div>
                  <div className="flex items-center gap-2 pr-1">
                     <span className="text-[12px] text-[#63716E] font-medium">
                       {filteredEmails.indexOf(activeEmail) + 1} of {filteredEmails.length}
                     </span>
                     <button 
                       type="button"
                       disabled={filteredEmails.indexOf(activeEmail) <= 0}
                       onClick={() => {
                         const prevIndex = filteredEmails.indexOf(activeEmail) - 1;
                         if (prevIndex >= 0) setActiveEmailId(filteredEmails[prevIndex].id);
                       }}
                       className="h-7 w-7 flex items-center justify-center bg-white rounded-[8px] border border-[#E5E6E6] hover:bg-[#F7F7F7] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed shadow-2xs transition-all"
                       title="Previous message"
                     >
                        <ChevronLeft className="h-4 w-4" />
                     </button>
                     <button 
                       type="button"
                       disabled={filteredEmails.indexOf(activeEmail) >= filteredEmails.length - 1}
                       onClick={() => {
                         const nextIndex = filteredEmails.indexOf(activeEmail) + 1;
                         if (nextIndex < filteredEmails.length) setActiveEmailId(filteredEmails[nextIndex].id);
                       }}
                       className="h-7 w-7 flex items-center justify-center bg-white rounded-[8px] border border-[#E5E6E6] hover:bg-[#F7F7F7] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed shadow-2xs transition-all"
                       title="Next message"
                     >
                        <ChevronRight className="h-4 w-4" />
                     </button>
                  </div>
               </div>

               {/* Detail Content Area */}
               <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                  <div className="flex flex-wrap items-start justify-between gap-2.5 mb-4 sm:mb-5">
                     <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <img 
                          src={activeEmail.avatar || `https://ui-avatars.com/api/?name=${activeEmail.sender}&background=0E4D41&color=fff`} 
                          className="h-9 w-9 rounded-full object-cover shrink-0 ring-1 ring-black/5" 
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0">
                           <p className="text-[14px] font-bold text-[#203430] leading-none mb-1 truncate">{activeEmail.sender}</p>
                           <p className="text-[11px] sm:text-[12px] text-[#63716E] leading-none truncate">{activeEmail.sender?.toLowerCase().replace(/\s/g, '.')}@company.com</p>
                        </div>
                     </div>
                     <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2">
                        <span className="text-[11px] text-[#777779] font-medium whitespace-nowrap">{activeEmail.date || "Today"} – {activeEmail.time}</span>
                        <div className="flex gap-2">
                           <button 
                             type="button"
                             onClick={handleReplyClick}
                             className="flex items-center gap-1.5 bg-white border border-[#DCE2E0] h-7 sm:h-6 px-2.5 rounded-[8px] group hover:bg-[#35BFA3] hover:border-[#35BFA3] transition-all cursor-pointer shadow-2xs"
                             title="Reply to message"
                           >
                              <Reply className="h-3 w-3 text-[#203430] group-hover:text-white transition-colors" />
                              <span className="text-[11px] font-semibold text-[#203430] group-hover:text-white transition-colors">Reply</span>
                           </button>
                           <button 
                             type="button"
                             onClick={handleForwardClick}
                             className="flex items-center gap-1.5 bg-white border border-[#DCE2E0] h-7 sm:h-6 px-2.5 rounded-[8px] group hover:bg-[#35BFA3] hover:border-[#35BFA3] transition-all cursor-pointer shadow-2xs"
                             title="Forward message"
                           >
                              <Forward className="h-3 w-3 text-[#203430] group-hover:text-white transition-colors" />
                              <span className="text-[11px] font-semibold text-[#203430] group-hover:text-white transition-colors">Forward</span>
                           </button>
                        </div>
                     </div>
                  </div>

                  <div className="h-px bg-[#E5E6E6] mb-5" />

                  <h2 className="text-[16px] sm:text-[18px] font-bold text-[#1E1E20] mb-5">{activeEmail.title}</h2>
                  
                  {/* Message body paragraphs */}
                  <div className="space-y-4 text-[12px] sm:text-[13px] text-[#434345] leading-relaxed">
                     {activeEmail.body ? (
                       activeEmail.body.split("\n").map((para: string, i: number) => (
                         <p key={i}>{para}</p>
                       ))
                     ) : (
                       <>
                         <p>Hi there,</p>
                         <p>{activeEmail.snippet}</p>
                         <p>Please review this conversation update. Let me know if further attachments or context are required.</p>
                         <p>Best regards,</p>
                         <p className="font-bold pt-2">– {activeEmail.sender?.split(' ')[0] || "Team Member"}</p>
                       </>
                     )}
                  </div>

                  {/* Thread History Responses */}
                  {activeEmail.replies && activeEmail.replies.length > 0 && (
                    <div className="mt-6 pt-5 border-t border-[#E5E6E6] space-y-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider">
                          Thread Responses ({activeEmail.replies.length})
                        </span>
                        <div className="h-px bg-[#E5E6E6] flex-1" />
                      </div>
                      {activeEmail.replies.map((reply: any, rIdx: number) => (
                        <div key={reply.id || rIdx} className="bg-[#F8FCF3] border border-[#006b5f]/15 rounded-xl p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="h-7 w-7 rounded-full bg-[#006b5f] text-white flex items-center justify-center text-xs font-bold shrink-0">
                                ME
                              </div>
                              <div>
                                <p className="text-[12px] font-bold text-[#203430] leading-none">{reply.sender}</p>
                                <p className="text-[10px] text-[#63716E] mt-0.5">{reply.date || "Today"} at {reply.time}</p>
                              </div>
                            </div>
                            <span className="text-[10px] font-bold text-[#35BFA3] bg-[#006b5f]/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                              <CheckCheck className="h-3 w-3" /> Sent
                            </span>
                          </div>
                          <p className="text-[12px] text-[#203430] whitespace-pre-wrap leading-relaxed pl-9">
                            {reply.text}
                          </p>
                          {reply.attachments && reply.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 pl-9 pt-1">
                              {reply.attachments.map((att: any, aIdx: number) => (
                                <span key={aIdx} className="text-[11px] bg-white border border-[#E5E6E6] rounded-md px-2 py-1 flex items-center gap-1.5 text-slate-700">
                                  <Paperclip className="h-3 w-3 text-[#35BFA3]" />
                                  <span className="font-medium truncate max-w-[120px]">{att.name}</span>
                                  <span className="text-[10px] text-slate-400">({att.size})</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
               </div>

               {/* Composition / Inline Reply Section */}
               <div 
                 ref={replySectionRef}
                 className="mt-4 border border-[#E5E6E6] rounded-[16px] overflow-hidden flex flex-col min-h-[210px] sm:min-h-[298px] bg-white shadow-2xs relative"
               >
                  <div className="p-3 sm:p-4 flex-1 flex flex-col gap-2.5 sm:gap-3">
                     {/* Header: To, Cc, Bcc, Maximize */}
                     <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                           <span className="text-[14px] text-[#63716E] font-medium">To:</span>
                           <div className="bg-[#F7F7F7] rounded-[6px] px-2 py-1 flex items-center gap-2 border border-[#E5E6E6]/60">
                              <span className="text-[13px] font-bold text-[#203430]">{activeEmail.sender}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  showToast("Recipient cleared. You can also click Forward to choose custom recipients.");
                                }}
                                className="text-[#63716E] hover:text-[#203430] p-0.5 cursor-pointer rounded"
                                title="Change recipient"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                           </div>
                        </div>
                        <div className="flex items-center gap-3">
                           <button
                             type="button"
                             onClick={() => setShowReplyCc(!showReplyCc)}
                             className={cn(
                               "text-[13px] font-semibold transition-colors cursor-pointer",
                               showReplyCc ? "text-[#35BFA3] font-bold underline" : "text-[#63716E] hover:text-[#203430]"
                             )}
                           >
                             Cc
                           </button>
                           <button
                             type="button"
                             onClick={() => setShowReplyBcc(!showReplyBcc)}
                             className={cn(
                               "text-[13px] font-semibold transition-colors cursor-pointer",
                               showReplyBcc ? "text-[#35BFA3] font-bold underline" : "text-[#63716E] hover:text-[#203430]"
                             )}
                           >
                             Bcc
                           </button>
                           <button
                             type="button"
                             onClick={handleExpandReplyToCompose}
                             className="text-[#63716E] hover:text-[#35BFA3] p-1 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                             title="Expand into full composer"
                           >
                             <Maximize2 className="h-4 w-4" />
                           </button>
                        </div>
                     </div>

                     {/* CC Row */}
                     {showReplyCc && (
                       <div className="flex items-center gap-2 py-1 px-2 bg-slate-50/70 rounded-lg border border-slate-200/60 animate-in fade-in duration-150">
                         <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cc:</span>
                         <div className="flex flex-wrap items-center gap-1.5 flex-1">
                           {replyCc.map((email, idx) => (
                             <span key={idx} className="bg-white border border-slate-200 text-xs px-2 py-0.5 rounded-md flex items-center gap-1 text-slate-700">
                               {email}
                               <button type="button" onClick={() => setReplyCc(prev => prev.filter((_, i) => i !== idx))} className="hover:text-[#0E4D41]">
                                 <X className="h-3 w-3" />
                               </button>
                             </span>
                           ))}
                           <input 
                             type="text"
                             value={replyCcInput}
                             onChange={(e) => setReplyCcInput(e.target.value)}
                             onKeyDown={(e) => {
                               if (e.key === "Enter" && replyCcInput.trim()) {
                                 e.preventDefault();
                                 setReplyCc(prev => [...prev, replyCcInput.trim()]);
                                 setReplyCcInput("");
                               }
                             }}
                             placeholder="Type Cc and press Enter..."
                             className="text-xs bg-transparent border-none outline-none flex-1 min-w-[120px]"
                           />
                         </div>
                       </div>
                     )}

                     {/* BCC Row */}
                     {showReplyBcc && (
                       <div className="flex items-center gap-2 py-1 px-2 bg-slate-50/70 rounded-lg border border-slate-200/60 animate-in fade-in duration-150">
                         <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Bcc:</span>
                         <div className="flex flex-wrap items-center gap-1.5 flex-1">
                           {replyBcc.map((email, idx) => (
                             <span key={idx} className="bg-white border border-slate-200 text-xs px-2 py-0.5 rounded-md flex items-center gap-1 text-slate-700">
                               {email}
                               <button type="button" onClick={() => setReplyBcc(prev => prev.filter((_, i) => i !== idx))} className="hover:text-[#0E4D41]">
                                 <X className="h-3 w-3" />
                               </button>
                             </span>
                           ))}
                           <input 
                             type="text"
                             value={replyBccInput}
                             onChange={(e) => setReplyBccInput(e.target.value)}
                             onKeyDown={(e) => {
                               if (e.key === "Enter" && replyBccInput.trim()) {
                                 e.preventDefault();
                                 setReplyBcc(prev => [...prev, replyBccInput.trim()]);
                                 setReplyBccInput("");
                               }
                             }}
                             placeholder="Type Bcc and press Enter..."
                             className="text-xs bg-transparent border-none outline-none flex-1 min-w-[120px]"
                           />
                         </div>
                       </div>
                     )}

                     {/* Format Bar */}
                     <div className="bg-[#F7F7F7] h-[38px] rounded-[8px] flex items-center px-3 gap-2 sm:gap-3 overflow-x-auto min-w-0 relative">
                        <button 
                          type="button"
                          onClick={handleReplyUndo}
                          className="h-6 w-6 flex items-center justify-center text-[#A4ACAB] hover:text-[#203430] hover:bg-white rounded transition-colors shrink-0"
                          title="Undo"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                        <button 
                          type="button"
                          onClick={handleReplyRedo}
                          className="h-6 w-6 flex items-center justify-center text-[#A4ACAB] hover:text-[#203430] hover:bg-white rounded transition-colors shrink-0"
                          title="Redo"
                        >
                          <RotateCw className="h-4 w-4" />
                        </button>
                        <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                        {/* Font Family Selector */}
                        <div className="relative shrink-0">
                          <button 
                            type="button"
                            onClick={() => setShowReplyFontMenu(!showReplyFontMenu)}
                            className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-white text-[12px] font-bold text-[#203430] transition-colors cursor-pointer"
                          >
                             <span>{replyFontFamily}</span>
                             <ChevronDown className="h-3 w-3" />
                          </button>
                          {showReplyFontMenu && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setShowReplyFontMenu(false)} />
                              <div className="absolute left-0 top-8 z-30 bg-white border border-[#E5E6E6] rounded-lg shadow-lg py-1 w-32 animate-in fade-in duration-100">
                                {["Sans Serif", "Serif", "Monospace", "Arial"].map(font => (
                                  <button
                                    key={font}
                                    type="button"
                                    onClick={() => {
                                      setReplyFontFamily(font);
                                      setShowReplyFontMenu(false);
                                    }}
                                    className={cn(
                                      "w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate-50",
                                      replyFontFamily === font ? "font-bold text-[#35BFA3]" : "text-slate-700"
                                    )}
                                  >
                                    {font}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>

                        <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                        {/* Font Size Selector */}
                        <div className="relative shrink-0">
                          <button 
                            type="button"
                            onClick={() => setShowReplyFontSizeMenu(!showReplyFontSizeMenu)}
                            className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-white text-[12px] font-bold text-[#203430] transition-colors cursor-pointer"
                            title="Font Size"
                          >
                             <Type className="h-4 w-4" />
                             <span className="text-[11px] font-medium">{replyFontSize}</span>
                             <ChevronDown className="h-3 w-3" />
                          </button>
                          {showReplyFontSizeMenu && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setShowReplyFontSizeMenu(false)} />
                              <div className="absolute left-0 top-8 z-30 bg-white border border-[#E5E6E6] rounded-lg shadow-lg py-1 w-28 animate-in fade-in duration-100">
                                {["Small", "Normal", "Large", "Huge"].map(sz => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => {
                                      setReplyFontSize(sz);
                                      setShowReplyFontSizeMenu(false);
                                    }}
                                    className={cn(
                                      "w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate-50",
                                      replyFontSize === sz ? "font-bold text-[#35BFA3]" : "text-slate-700"
                                    )}
                                  >
                                    {sz}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>

                        <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                        {/* Formatting Toggles */}
                        <div className="flex items-center gap-1 shrink-0">
                           <button 
                             type="button"
                             onClick={() => setIsReplyBold(!isReplyBold)}
                             className={cn(
                               "h-6 w-6 rounded flex items-center justify-center transition-colors cursor-pointer",
                               isReplyBold ? "bg-[#35BFA3] text-white" : "text-[#203430] hover:bg-white"
                             )}
                             title="Bold"
                           >
                             <Bold className="h-3.5 w-3.5" />
                           </button>
                           <button 
                             type="button"
                             onClick={() => setIsReplyItalic(!isReplyItalic)}
                             className={cn(
                               "h-6 w-6 rounded flex items-center justify-center transition-colors cursor-pointer",
                               isReplyItalic ? "bg-[#35BFA3] text-white" : "text-[#203430] hover:bg-white"
                             )}
                             title="Italic"
                           >
                             <Italic className="h-3.5 w-3.5" />
                           </button>
                           <button 
                             type="button"
                             onClick={() => setIsReplyUnderline(!isReplyUnderline)}
                             className={cn(
                               "h-6 w-6 rounded flex items-center justify-center transition-colors cursor-pointer",
                               isReplyUnderline ? "bg-[#35BFA3] text-white" : "text-[#203430] hover:bg-white"
                             )}
                             title="Underline"
                           >
                             <Underline className="h-3.5 w-3.5" />
                           </button>
                        </div>

                        <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                        {/* Alignment */}
                        <button 
                          type="button"
                          onClick={() => {
                            const next = replyTextAlign === "left" ? "center" : replyTextAlign === "center" ? "right" : "left";
                            setReplyTextAlign(next);
                            showToast(`Aligned ${next}`);
                          }}
                          className="h-6 w-6 rounded flex items-center justify-center text-[#203430] hover:bg-white transition-colors cursor-pointer shrink-0"
                          title={`Align: ${replyTextAlign}`}
                        >
                          {replyTextAlign === "center" ? (
                            <AlignCenter className="h-3.5 w-3.5" />
                          ) : replyTextAlign === "right" ? (
                            <AlignRight className="h-3.5 w-3.5" />
                          ) : (
                            <AlignLeft className="h-3.5 w-3.5" />
                          )}
                        </button>

                        {/* List bullets */}
                        <button 
                          type="button"
                          onClick={() => {
                            setReplyText(prev => prev + (prev.endsWith("\n") || !prev ? "• " : "\n• "));
                            replyInputRef.current?.focus();
                          }}
                          className="h-6 w-6 rounded flex items-center justify-center text-[#203430] hover:bg-white transition-colors cursor-pointer shrink-0"
                          title="Bullet list"
                        >
                          <ListOrdered className="h-3.5 w-3.5" />
                        </button>

                        <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                        {/* Extended Format Menu */}
                        <div className="relative shrink-0">
                          <button 
                            type="button"
                            onClick={() => setShowReplyMoreFormat(!showReplyMoreFormat)}
                            className="h-6 w-6 rounded flex items-center justify-center text-[#203430] hover:bg-white transition-colors cursor-pointer"
                            title="More formatting"
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                          {showReplyMoreFormat && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setShowReplyMoreFormat(false)} />
                              <div className="absolute right-0 top-8 z-30 bg-white border border-[#E5E6E6] rounded-lg shadow-lg py-1 w-36 animate-in fade-in duration-100 text-left">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyText(prev => prev + "\n> ");
                                    setShowReplyMoreFormat(false);
                                    replyInputRef.current?.focus();
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                >
                                  <Quote className="h-3 w-3" /> Quote
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyText(prev => prev + "\n```\n// code snippet\n```\n");
                                    setShowReplyMoreFormat(false);
                                    replyInputRef.current?.focus();
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                >
                                  <Code className="h-3 w-3" /> Code Block
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsReplyBold(false);
                                    setIsReplyItalic(false);
                                    setIsReplyUnderline(false);
                                    setReplyTextAlign("left");
                                    setReplyFontFamily("Sans Serif");
                                    setReplyFontSize("Normal");
                                    setShowReplyMoreFormat(false);
                                    showToast("Formatting cleared");
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                                >
                                  Clear formatting
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                     </div>

                     {/* Textarea */}
                     <textarea 
                       ref={replyInputRef}
                       value={replyText}
                       onChange={(e) => {
                         const val = e.target.value;
                         setReplyText(val);
                         setReplyHistory(prev => [...prev.slice(0, replyHistoryIndex + 1), val]);
                         setReplyHistoryIndex(prev => prev + 1);
                       }}
                       placeholder={`Type your response to ${activeEmail.sender}...`} 
                       style={{
                         fontFamily: replyFontFamily === "Serif" ? "Georgia, serif" : replyFontFamily === "Monospace" ? "Courier New, monospace" : "inherit",
                         fontWeight: isReplyBold ? "bold" : "normal",
                         fontStyle: isReplyItalic ? "italic" : "normal",
                         textDecoration: isReplyUnderline ? "underline" : "none",
                         textAlign: replyTextAlign,
                         fontSize: replyFontSize === "Small" ? "12px" : replyFontSize === "Large" ? "16px" : replyFontSize === "Huge" ? "18px" : "14px",
                       }}
                       className="flex-1 w-full bg-transparent outline-none resize-none text-[#203430] placeholder:text-[#A4ACAB] min-h-[90px] leading-relaxed transition-all"
                     />

                     {/* Reply Attachments Preview */}
                     {replyAttachments.length > 0 && (
                       <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E6E6]/60">
                         {replyAttachments.map((att, aIdx) => (
                           <div key={att.id || aIdx} className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 flex items-center gap-2 text-xs">
                             <Paperclip className="h-3.5 w-3.5 text-[#35BFA3]" />
                             <span className="font-medium text-slate-800 truncate max-w-[130px]">{att.name}</span>
                             <span className="text-[10px] text-slate-400">({att.size})</span>
                             <button
                               type="button"
                               onClick={() => setReplyAttachments(prev => prev.filter((_, i) => i !== aIdx))}
                               className="text-slate-400 hover:text-[#203430] ml-1 cursor-pointer"
                             >
                               <X className="h-3 w-3" />
                             </button>
                           </div>
                         ))}
                       </div>
                     )}
                  </div>

                  {/* Bottom Send Bar */}
                  <div className="bg-[#F7F7F7] p-3 sm:p-4 flex items-center justify-between border-t border-[#E5E6E6] relative">
                     <div className="flex gap-3 sm:gap-4 items-center">
                        {/* Send Button Group */}
                        <div className="flex overflow-hidden rounded-[8px] shrink-0 shadow-2xs relative">
                           <button 
                             type="button"
                             disabled={replySendStatus !== "idle"}
                             onClick={handleSendMessage}
                             className={cn(
                               "px-3.5 py-1.5 text-[12px] font-semibold flex items-center gap-2 transition-all cursor-pointer",
                               replySendStatus === "sending" && "bg-slate-400 text-white cursor-not-allowed",
                               replySendStatus === "sent" && "bg-[#35BFA3] text-white",
                               replySendStatus === "idle" && "bg-[#35BFA3] hover:bg-[#28C2A9] text-white"
                             )}
                           >
                              {replySendStatus === "sending" ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Sending...</span>
                                </>
                              ) : replySendStatus === "sent" ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Sent!</span>
                                </>
                              ) : (
                                <span>Send Message</span>
                              )}
                           </button>
                           <div className="w-px bg-white/20" />
                           <button 
                             type="button"
                             disabled={replySendStatus !== "idle"}
                             onClick={() => setShowReplyScheduleMenu(!showReplyScheduleMenu)}
                             className="bg-[#28C2A9] text-white px-2 py-1.5 flex items-center justify-center hover:bg-[#35BFA3] transition-colors cursor-pointer"
                             title="Schedule Send"
                           >
                              <ChevronDown className="h-4 w-4" />
                           </button>

                           {/* Schedule Send Dropdown */}
                           {showReplyScheduleMenu && (
                             <>
                               <div className="fixed inset-0 z-20" onClick={() => setShowReplyScheduleMenu(false)} />
                               <div className="absolute left-0 bottom-11 z-30 bg-white border border-[#E5E6E6] rounded-xl shadow-xl py-2 w-56 animate-in fade-in zoom-in-95 duration-150 text-left">
                                 <div className="px-3 py-1.5 border-b border-[#E5E6E6] flex items-center gap-2 text-[11px] font-bold text-[#63716E] uppercase tracking-wider">
                                   <Clock className="h-3.5 w-3.5 text-[#35BFA3]" /> Schedule Send
                                 </div>
                                 {[
                                   { label: "Tomorrow morning", time: "8:00 AM" },
                                   { label: "Tomorrow afternoon", time: "1:00 PM" },
                                   { label: "Monday morning", time: "8:00 AM" },
                                   { label: "Custom time...", time: "Select time" },
                                 ].map((item, idx) => (
                                   <button
                                     key={idx}
                                     type="button"
                                     onClick={() => {
                                       showToast(`Reply scheduled for ${item.label} (${item.time})`);
                                       setShowReplyScheduleMenu(false);
                                       setReplyText("");
                                       setReplyAttachments([]);
                                     }}
                                     className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between text-xs transition-colors cursor-pointer"
                                   >
                                     <span className="font-medium text-[#203430]">{item.label}</span>
                                     <span className="text-[10px] text-[#63716E]">{item.time}</span>
                                   </button>
                                 ))}
                               </div>
                             </>
                           )}
                        </div>

                        {/* Media and Emoji Actions */}
                        <div className="flex items-center gap-3 relative">
                           <button
                             type="button"
                             onClick={() => replyFileInputRef.current?.click()}
                             className="text-[#63716E] hover:text-[#35BFA3] transition-colors cursor-pointer p-1 rounded hover:bg-white"
                             title="Attach File"
                           >
                             <Paperclip className="h-5 w-5 shrink-0" />
                           </button>
                           <button
                             type="button"
                             onClick={() => setShowReplyEmojiPicker(!showReplyEmojiPicker)}
                             className={cn(
                               "text-[#63716E] hover:text-[#35BFA3] transition-colors cursor-pointer p-1 rounded hover:bg-white",
                               showReplyEmojiPicker && "text-[#35BFA3] bg-white"
                             )}
                             title="Insert Emoji"
                           >
                             <Smile className="h-5 w-5 shrink-0" />
                           </button>
                           <button
                             type="button"
                             onClick={() => replyImageInputRef.current?.click()}
                             className="text-[#63716E] hover:text-[#35BFA3] transition-colors cursor-pointer p-1 rounded hover:bg-white"
                             title="Attach Image"
                           >
                             <Image className="h-5 w-5 shrink-0" />
                           </button>

                           {/* Emoji Picker Popover */}
                           {showReplyEmojiPicker && (
                             <>
                               <div className="fixed inset-0 z-20" onClick={() => setShowReplyEmojiPicker(false)} />
                               <div className="absolute left-6 bottom-11 z-30 bg-white border border-[#E5E6E6] rounded-xl shadow-xl p-3 w-64 animate-in fade-in zoom-in-95 duration-150">
                                 <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                                   <span className="text-[12px] font-bold text-[#203430]">Insert Emoji</span>
                                   <button 
                                     type="button"
                                     onClick={() => setShowReplyEmojiPicker(false)}
                                     className="text-[#63716E] hover:text-[#203430] p-0.5 rounded hover:bg-slate-100"
                                   >
                                     <X className="h-3.5 w-3.5" />
                                   </button>
                                 </div>
                                 <div className="grid grid-cols-6 gap-1.5 text-lg">
                                   {["👍", "🙌", "😊", "✅", "💼", "🚀", "❤️", "👏", "🎉", "📝", "📅", "🤝", "🔥", "💡", "⚡", "✨", "📌", "⭐"].map(emoji => (
                                     <button
                                       key={emoji}
                                       type="button"
                                       onClick={() => {
                                         setReplyText(prev => prev + emoji);
                                         setShowReplyEmojiPicker(false);
                                         replyInputRef.current?.focus();
                                       }}
                                       className="h-8 w-8 flex items-center justify-center hover:bg-slate-100 rounded cursor-pointer transition-colors"
                                     >
                                       {emoji}
                                     </button>
                                   ))}
                                 </div>
                               </div>
                             </>
                           )}
                        </div>
                     </div>

                     {/* Discard Draft Button */}
                     <button
                       type="button"
                       onClick={() => {
                         if (!replyText && replyAttachments.length === 0) return;
                         setReplyText("");
                         setReplyAttachments([]);
                         setShowReplyCc(false);
                         setShowReplyBcc(false);
                         setReplyCc([]);
                         setReplyBcc([]);
                         showToast("Draft response discarded");
                       }}
                       className="p-1.5 hover:bg-slate-200/60 rounded-lg shrink-0 transition-colors cursor-pointer"
                       title="Discard Response Draft"
                     >
                       <Trash2 className="h-4.5 w-4.5 text-[#63716E] hover:text-[#203430] transition-colors shrink-0" />
                     </button>
                  </div>
               </div>
             </>
           )}
        </div>
      </div>

      <footer className="mt-8 sm:mt-10 pt-6 pb-24 sm:py-8 border-t border-[#E5E6E6] flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-6 px-4">
         <div className="flex flex-col sm:flex-row items-center gap-6 lg:gap-16 font-sans">
            <p className="text-[12px] font-bold text-[#203430]">Copyright © 2025 Peterdraw</p>
            <div className="flex gap-6">
               {['Privacy Policy', 'Term and conditions', 'Contact'].map(l => (
                 <a key={l} href="#" className="text-[12px] text-[#63716E] hover:text-brand transition-colors whitespace-nowrap">{l}</a>
               ))}
            </div>
         </div>
      </footer>

      {/* Hidden file input for attachments */}
      <input 
        type="file"
        id="compose-hidden-file-input"
        ref={composeFileInputRef}
        onChange={handleComposeFileUpload}
        className="hidden"
        multiple
      />
      <input 
        type="file"
        id="compose-hidden-image-input"
        ref={composeImageInputRef}
        accept="image/*"
        onChange={handleComposeImageUpload}
        className="hidden"
        multiple
      />
      <input 
        type="file"
        id="reply-hidden-file-input"
        ref={replyFileInputRef}
        onChange={handleReplyFileUpload}
        className="hidden"
        multiple
      />
      <input 
        type="file"
        id="reply-hidden-image-input"
        ref={replyImageInputRef}
        accept="image/*"
        onChange={handleReplyFileUpload}
        className="hidden"
        multiple
      />

      {/* Compose Modal */}
      {isComposeOpen && (
        <div 
          id="compose-modal-overlay"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#203430]/60 backdrop-blur-xs cursor-default"
        >
          <div 
            id="compose-modal-card"
            className="bg-white w-full max-w-3xl rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] md:max-h-[88vh] border border-[#EBECEB] overflow-hidden animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="sm:hidden flex justify-center pt-2 pb-1 bg-white shrink-0">
              <div className="w-9 h-1 rounded-full bg-[#E5E6E6]" />
            </div>
            <header 
              id="compose-modal-header"
              className="flex items-center justify-between px-3.5 py-3 sm:px-5 sm:py-4 border-b border-[#E5E6E6] bg-[#F8FCF3] shrink-0"
            >
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                  <Mail className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[15px] sm:text-[16px] font-bold text-[#203430] leading-tight truncate">
                    {composeModalMode === "reply" ? "Reply to Message" : composeModalMode === "forward" ? "Forward Message" : "New Message"}
                  </h2>
                  <p className="text-[10px] font-black uppercase tracking-[0.07em] text-[#63716E] mt-0.5">
                    {composeModalMode === "reply" ? "Direct Reply" : composeModalMode === "forward" ? "Forward Correspondence" : "Direct Message"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button 
                  id="compose-header-minimize"
                  onClick={() => {
                    setIsComposeOpen(false);
                    showToast("Draft minimized. Click New Message to resume.");
                  }}
                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-[8px] border border-[#E5E6E6] bg-white text-[#63716E] hover:bg-[#F7F7F7] hover:text-[#203430] transition-colors flex items-center justify-center cursor-pointer" 
                  title="Minimize"
                  type="button"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button 
                  id="compose-header-close"
                  onClick={() => handleCloseComposeModal(false)}
                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-[8px] border border-[#E5E6E6] bg-white text-[#63716E] hover:bg-[#F7F7F7] hover:text-[#203430] transition-colors flex items-center justify-center cursor-pointer" 
                  title="Close & Discard"
                  type="button"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Scrollable Input and Editor Canvas */}
            <div 
              id="compose-modal-body"
              className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar p-3.5 sm:p-5 space-y-4 sm:space-y-5"
            >
              {/* Recipients Row */}
              <div id="compose-recipient-block" className="space-y-2 relative">
                <div className="flex items-center justify-between gap-2">
                  <label id="compose-field-to" className="text-[12px] font-bold text-[#63716E]">To</label>
                  <div className="flex gap-2.5 text-[11px] font-bold select-none">
                    <button
                      type="button"
                      onClick={() => setShowCc(!showCc)}
                      className={cn(
                        "border-none bg-transparent cursor-pointer transition-colors",
                        showCc ? "text-[#35BFA3]" : "text-[#63716E] hover:text-[#35BFA3]"
                      )}
                    >
                      {showCc ? "— Hide Cc" : "+ Add Cc"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBcc(!showBcc)}
                      className={cn(
                        "border-none bg-transparent cursor-pointer transition-colors",
                        showBcc ? "text-[#35BFA3]" : "text-[#63716E] hover:text-[#35BFA3]"
                      )}
                    >
                      {showBcc ? "— Hide Bcc" : "+ Add Bcc"}
                    </button>
                  </div>
                </div>

                {/* To input field with chips */}
                <div className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[42px] bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] focus-within:border-[#35BFA3] focus-within:bg-white transition-all">
                  {composeTo.map((rec, i) => (
                    <div 
                      key={i} 
                      id={`compose-chip-${rec.name.replace(/\s+/g, '-').toLowerCase()}`}
                      className={cn(
                        "group flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11px] font-bold transition-all select-none",
                        rec.type === "department" 
                          ? "bg-[#E4F2D3] text-[#0E4D41]" 
                          : "bg-white border border-[#E5E6E6] text-[#203430]"
                      )}
                    >
                      {rec.type === "department" ? (
                        <Users className="h-3.5 w-3.5" />
                      ) : rec.avatar ? (
                        <img 
                          src={rec.avatar} 
                          alt={rec.name} 
                          className="h-4.5 w-4.5 rounded-full object-cover border border-white shrink-0" 
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="h-4.5 w-4.5 rounded-full bg-slate-300 flex items-center justify-center font-bold text-[9px] text-[#191c1d] shrink-0">
                          {rec.name.substring(0, 1).toUpperCase()}
                        </div>
                      )}
                      <span>{rec.name}</span>
                      <button 
                        onClick={() => {
                          setComposeTo(prev => prev.filter((_, idx) => idx !== i));
                          showToast(`Recipient removed: ${rec.name}`);
                        }}
                        className="ml-1 opacity-60 hover:opacity-100 transition-opacity border-none bg-transparent cursor-pointer"
                        type="button"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}

                  <input 
                    type="text"
                    id="compose-recipient-typeahead"
                    value={recipientInput}
                    onChange={(e) => {
                      setRecipientInput(e.target.value);
                      setShowRecipientSuggestions(true);
                    }}
                    onFocus={() => setShowRecipientSuggestions(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && recipientInput.trim()) {
                        setComposeTo(prev => [...prev, { type: "individual", name: recipientInput.trim() }]);
                        setRecipientInput("");
                        setShowRecipientSuggestions(false);
                        showToast(`Added: ${recipientInput.trim()}`);
                      }
                    }}
                    className="flex-1 min-w-[120px] bg-transparent border-none text-[12px] text-[#203430] placeholder:text-[#A4ACAB] p-0 outline-none" 
                    placeholder="Type a name or email address..."
                  />
                </div>

                {showRecipientSuggestions && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowRecipientSuggestions(false)} />
                    <div 
                      id="compose-suggestions-list"
                      className="absolute left-0 right-0 top-full mt-1.5 z-20 max-h-[220px] overflow-y-auto bg-white border border-[#E5E6E6] rounded-xl shadow-lg py-1.5 custom-scrollbar animate-in fade-in slide-in-from-top-1 duration-150"
                    >
                      {filteredSuggestions.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-[#A4ACAB] text-center select-none font-medium">
                          No team members found for &quot;{recipientInput}&quot;
                        </div>
                      ) : (
                        <div className="px-2 py-1 space-y-0.5">
                          <span className="block px-2 pb-1 text-[10px] font-black text-[#63716E] uppercase tracking-[0.07em] select-none">Suggested Contacts</span>
                          {filteredSuggestions.map((opt, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setComposeTo(prev => [...prev, opt]);
                                setRecipientInput("");
                                setShowRecipientSuggestions(false);
                                showToast(`Added recipient: ${opt.name}`);
                              }}
                              className="w-full flex items-center gap-3 px-2.5 py-1.5 hover:bg-[#F8FCF3] rounded-xl transition-colors text-left border-none bg-transparent cursor-pointer"
                            >
                              {opt.type === "department" ? (
                                <div className="h-8 w-8 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                                  <Users className="h-4 w-4" />
                                </div>
                              ) : opt.avatar ? (
                                <img src={opt.avatar} className="h-8 w-8 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" />
                              ) : (
                                <div className="h-8 w-8 rounded-full bg-[#D4E7D8] flex items-center justify-center font-bold text-[#0E4D41] shrink-0 text-xs">
                                  {opt.name.substring(0, 1)}
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-[#203430] leading-tight">{opt.name}</p>
                                <p className="text-[10px] text-[#63716E] truncate leading-none mt-0.5">{opt.type === "department" ? "All Team Members" : opt.email}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* CC Input Row */}
                {showCc && (
                  <div className="space-y-1 pt-1 animate-in fade-in duration-150">
                    <label className="text-[12px] font-bold text-[#63716E]">Cc</label>
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[38px] bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] focus-within:border-[#35BFA3] focus-within:bg-white transition-all">
                      {composeCc.map((rec, i) => (
                        <div key={i} className="flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-white border border-[#E5E6E6] text-[11px] font-bold text-[#203430]">
                          <span>{rec.name}</span>
                          <button
                            type="button"
                            onClick={() => setComposeCc(prev => prev.filter((_, idx) => idx !== i))}
                            className="hover:text-[#0E4D41] border-none bg-transparent cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      <input
                        type="text"
                        value={ccInput}
                        onChange={(e) => setCcInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && ccInput.trim()) {
                            setComposeCc(prev => [...prev, { name: ccInput.trim() }]);
                            setCcInput("");
                            showToast(`Added Cc: ${ccInput.trim()}`);
                          }
                        }}
                        placeholder="Type Cc recipient and press Enter..."
                        className="flex-1 min-w-[150px] bg-transparent border-none focus:ring-0 text-xs text-slate-800 outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* BCC Input Row */}
                {showBcc && (
                  <div className="space-y-1 pt-1 animate-in fade-in duration-150">
                    <label className="text-[12px] font-bold text-[#63716E]">Bcc</label>
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[38px] bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] focus-within:border-[#35BFA3] focus-within:bg-white transition-all">
                      {composeBcc.map((rec, i) => (
                        <div key={i} className="flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-white border border-[#E5E6E6] text-[11px] font-bold text-[#203430]">
                          <span>{rec.name}</span>
                          <button
                            type="button"
                            onClick={() => setComposeBcc(prev => prev.filter((_, idx) => idx !== i))}
                            className="hover:text-[#0E4D41] border-none bg-transparent cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      <input
                        type="text"
                        value={bccInput}
                        onChange={(e) => setBccInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && bccInput.trim()) {
                            setComposeBcc(prev => [...prev, { name: bccInput.trim() }]);
                            setBccInput("");
                            showToast(`Added Bcc: ${bccInput.trim()}`);
                          }
                        }}
                        placeholder="Type Bcc recipient and press Enter..."
                        className="flex-1 min-w-[150px] bg-transparent border-none focus:ring-0 text-xs text-slate-800 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Subject Row */}
              <div id="compose-subject-block" className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label id="compose-field-subject" className="text-[12px] font-bold text-[#63716E]">Subject</label>
                  {isHighPriority && (
                    <span className="text-[10px] font-bold bg-[#FFF8E7] text-[#203430] px-2 py-0.5 rounded-[12px] flex items-center gap-1">
                      <AlertOctagon className="h-3 w-3 text-[#F8C947]" /> High Priority
                    </span>
                  )}
                </div>
                <input 
                  type="text"
                  id="compose-subject-input"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  className="w-full h-[38px] px-3 bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] outline-none focus:border-[#35BFA3] focus:bg-white transition-all text-[12px] font-bold text-[#203430] placeholder:text-[#A4ACAB]" 
                  placeholder="Enter subject..." 
                />
              </div>

              {/* Editor */}
              <div id="compose-editor-box" className="border border-[#EBECEB] rounded-[16px] overflow-hidden flex flex-col bg-white shadow-2xs">
                <div className="bg-[#F7F7F7] h-[38px] border-b border-[#E5E6E6] flex items-center px-3 gap-2 sm:gap-3 overflow-x-auto min-w-0 relative">
                  <button 
                    type="button"
                    onClick={handleComposeUndo}
                    className="h-6 w-6 flex items-center justify-center text-[#A4ACAB] hover:text-[#203430] hover:bg-white rounded transition-colors shrink-0 cursor-pointer"
                    title="Undo"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button 
                    type="button"
                    onClick={handleComposeRedo}
                    className="h-6 w-6 flex items-center justify-center text-[#A4ACAB] hover:text-[#203430] hover:bg-white rounded transition-colors shrink-0 cursor-pointer"
                    title="Redo"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                  <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                  {/* Font Family Selector */}
                  <div className="relative shrink-0">
                    <button 
                      type="button"
                      onClick={() => setShowComposeFontMenu(!showComposeFontMenu)}
                      className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-white text-[12px] font-bold text-[#203430] transition-colors cursor-pointer"
                    >
                      <span>{composeFontFamily}</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    {showComposeFontMenu && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setShowComposeFontMenu(false)} />
                        <div className="absolute left-0 top-8 z-30 bg-white border border-[#E5E6E6] rounded-lg shadow-lg py-1 w-32 animate-in fade-in duration-100">
                          {["Sans Serif", "Serif", "Monospace", "Arial"].map(font => (
                            <button
                              key={font}
                              type="button"
                              onClick={() => {
                                setComposeFontFamily(font);
                                setShowComposeFontMenu(false);
                              }}
                              className={cn(
                                "w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate-50 cursor-pointer",
                                composeFontFamily === font ? "font-bold text-[#35BFA3]" : "text-[#203430]"
                              )}
                            >
                              {font}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                  {/* Font Size Selector */}
                  <div className="relative shrink-0">
                    <button 
                      type="button"
                      onClick={() => setShowComposeFontSizeMenu(!showComposeFontSizeMenu)}
                      className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-white text-[12px] font-bold text-[#203430] transition-colors cursor-pointer"
                      title="Font Size"
                    >
                      <Type className="h-4 w-4" />
                      <span className="text-[11px] font-medium">{composeFontSize}</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    {showComposeFontSizeMenu && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setShowComposeFontSizeMenu(false)} />
                        <div className="absolute left-0 top-8 z-30 bg-white border border-[#E5E6E6] rounded-lg shadow-lg py-1 w-28 animate-in fade-in duration-100">
                          {["Small", "Normal", "Large", "Huge"].map(sz => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                setComposeFontSize(sz);
                                setShowComposeFontSizeMenu(false);
                              }}
                              className={cn(
                                "w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate-50 cursor-pointer",
                                composeFontSize === sz ? "font-bold text-[#35BFA3]" : "text-slate-700"
                              )}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                  {/* Formatting Toggles */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button 
                      type="button"
                      onClick={() => setIsBold(!isBold)}
                      className={cn(
                        "h-6 w-6 rounded flex items-center justify-center transition-colors cursor-pointer",
                        isBold ? "bg-[#35BFA3] text-white" : "text-[#203430] hover:bg-white"
                      )}
                      title="Bold"
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </button>
                    <button 
                      type="button"
                      onClick={() => setIsItalic(!isItalic)}
                      className={cn(
                        "h-6 w-6 rounded flex items-center justify-center transition-colors cursor-pointer",
                        isItalic ? "bg-[#35BFA3] text-white" : "text-[#203430] hover:bg-white"
                      )}
                      title="Italic"
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </button>
                    <button 
                      type="button"
                      onClick={() => setIsUnderline(!isUnderline)}
                      className={cn(
                        "h-6 w-6 rounded flex items-center justify-center transition-colors cursor-pointer",
                        isUnderline ? "bg-[#35BFA3] text-white" : "text-[#203430] hover:bg-white"
                      )}
                      title="Underline"
                    >
                      <Underline className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                  {/* Alignment */}
                  <button 
                    type="button"
                    onClick={() => {
                      const next = textAlign === "left" ? "center" : textAlign === "center" ? "right" : "left";
                      setTextAlign(next);
                      showToast(`Aligned ${next}`);
                    }}
                    className="h-6 w-6 rounded flex items-center justify-center text-[#203430] hover:bg-white transition-colors cursor-pointer shrink-0"
                    title={`Align: ${textAlign}`}
                  >
                    {textAlign === "center" ? (
                      <AlignCenter className="h-3.5 w-3.5" />
                    ) : textAlign === "right" ? (
                      <AlignRight className="h-3.5 w-3.5" />
                    ) : (
                      <AlignLeft className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {/* List bullets */}
                  <button 
                    type="button"
                    onClick={() => {
                      setComposeBody(prev => prev + (prev.endsWith("\n") || !prev ? "• " : "\n• "));
                    }}
                    className="h-6 w-6 rounded flex items-center justify-center text-[#203430] hover:bg-white transition-colors cursor-pointer shrink-0"
                    title="Bullet list"
                  >
                    <ListOrdered className="h-3.5 w-3.5" />
                  </button>

                  <div className="w-px h-5 bg-[#E5E6E6] shrink-0" />

                  {/* Extended Format Menu */}
                  <div className="relative shrink-0">
                    <button 
                      type="button"
                      onClick={() => setShowMoreFormatMenu(!showMoreFormatMenu)}
                      className="h-6 w-6 rounded flex items-center justify-center text-[#203430] hover:bg-white transition-colors cursor-pointer"
                      title="More formatting"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    {showMoreFormatMenu && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setShowMoreFormatMenu(false)} />
                        <div className="absolute right-0 top-8 z-30 bg-white border border-[#E5E6E6] rounded-lg shadow-lg py-1 w-44 animate-in fade-in duration-100 text-left">
                          <button
                            type="button"
                            onClick={() => {
                              setComposeBody(prev => prev + "\n> ");
                              setShowMoreFormatMenu(false);
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                          >
                            <Quote className="h-3 w-3" /> Quote
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setComposeBody(prev => prev + "\n```\n// code snippet\n```\n");
                              setShowMoreFormatMenu(false);
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                          >
                            <Code className="h-3 w-3" /> Code Block
                          </button>
                          <div className="px-3 py-1.5 border-t border-slate-100">
                            <span className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Color</span>
                            <div className="flex gap-1.5">
                              {["#203430", "#006b5f", "#ba1a1a", "#d97706", "#2563eb", "#7c3aed"].map(col => (
                                <button
                                  key={col}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTextColor(col);
                                    setShowMoreFormatMenu(false);
                                  }}
                                  className="h-4 w-4 rounded-full border border-slate-200 cursor-pointer hover:scale-110"
                                  style={{ backgroundColor: col }}
                                />
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setIsBold(false);
                              setIsItalic(false);
                              setIsUnderline(false);
                              setTextAlign("left");
                              setComposeFontFamily("Sans Serif");
                              setComposeFontSize("Normal");
                              setSelectedTextColor("#203430");
                              setShowMoreFormatMenu(false);
                              showToast("Formatting cleared");
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 border-t border-slate-100 cursor-pointer"
                          >
                            Clear formatting
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Body Canvas Textarea */}
                <textarea 
                  id="compose-body-textarea"
                  value={composeBody}
                  onChange={(e) => {
                    const val = e.target.value;
                    setComposeBody(val);
                    setComposeHistory(prev => [...prev.slice(0, composeHistoryIndex + 1), val]);
                    setComposeHistoryIndex(prev => prev + 1);
                  }}
                  style={{
                    fontFamily: composeFontFamily === "Serif" ? "Georgia, serif" : composeFontFamily === "Monospace" ? "Courier New, monospace" : "inherit",
                    fontSize: composeFontSize === "Small" ? "12px" : composeFontSize === "Large" ? "16px" : composeFontSize === "Huge" ? "18px" : "14px",
                    fontWeight: isBold ? "bold" : "normal",
                    fontStyle: isItalic ? "italic" : "normal",
                    textDecoration: isUnderline ? "underline" : "none",
                    textAlign: textAlign,
                    color: selectedTextColor
                  }}
                  className="w-full h-40 md:h-48 p-4 bg-white text-[13px] leading-relaxed border-none resize-none placeholder:text-[#A4ACAB] outline-none text-[#203430]" 
                  placeholder="Write your message here..."
                />
              </div>

              {composeAttachments.length > 0 && (
                <div id="compose-attachments-list" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[12px] font-bold text-[#63716E]">Attachments ({composeAttachments.length})</label>
                    <button 
                      id="compose-add-attachment-btn"
                      onClick={() => composeFileInputRef.current?.click()}
                      className="text-xs font-bold text-[#35BFA3] hover:text-[#28C2A9] transition-colors flex items-center gap-1 border-none bg-transparent outline-none cursor-pointer"
                      type="button"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add File</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[140px] overflow-y-auto custom-scrollbar pr-1">
                    {composeAttachments.map((fRecord) => (
                      <div 
                        key={fRecord.id} 
                        id={`compose-file-${fRecord.id}`}
                        className="flex items-center gap-3 p-3 border border-[#EBECEB] rounded-xl bg-white hover:border-[#35BFA3]/40 transition-all group"
                      >
                        {fRecord.avatar ? (
                          <div className="size-9 bg-[#F7F7F7] rounded-xl overflow-hidden shrink-0 border border-[#EBECEB]">
                            <img src={fRecord.avatar} alt={fRecord.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          </div>
                        ) : (
                          <div className="size-9 bg-[#E4F2D3] text-[#0E4D41] rounded-xl flex items-center justify-center shrink-0 font-bold text-[10px]">
                            DOC
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-[#203430] truncate">{fRecord.name}</p>
                          <p className="text-[10px] text-[#63716E] font-medium">{fRecord.size} • {fRecord.type}</p>
                        </div>
                        <button 
                          onClick={() => {
                            setComposeAttachments(prev => prev.filter(a => a.id !== fRecord.id));
                            showToast(`Removed attachment: ${fRecord.name}`);
                          }}
                          className="h-7 w-7 rounded-[8px] border border-[#E5E6E6] bg-white text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] flex items-center justify-center transition-all cursor-pointer"
                          type="button"
                          title="Remove attachment"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <footer 
              id="compose-modal-footer"
              className="bg-white p-3 sm:px-5 sm:py-4 flex items-center justify-between border-t border-[#E5E6E6] relative shrink-0"
            >
              <div className="flex gap-2.5 sm:gap-3 items-center">
                <div className="flex overflow-hidden rounded-xl shrink-0 shadow-2xs relative">
                  <button 
                    id="compose-action-send"
                    type="button"
                    disabled={composeSendStatus !== "idle"}
                    onClick={handleComposeSend}
                    className={cn(
                      "h-9 px-4 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer select-none",
                      composeSendStatus === "sending" && "bg-[#A4ACAB] text-white cursor-not-allowed",
                      composeSendStatus === "sent" && "bg-[#35BFA3] text-white",
                      composeSendStatus === "idle" && "bg-[#35BFA3] hover:bg-[#28C2A9] text-white"
                    )}
                  >
                    {composeSendStatus === "sending" ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : composeSendStatus === "sent" ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Sent!</span>
                      </>
                    ) : (
                      <span>Send Message</span>
                    )}
                  </button>
                  <div className="w-px bg-white/20" />
                  <button 
                    type="button"
                    disabled={composeSendStatus !== "idle"}
                    onClick={() => setShowScheduleMenu(!showScheduleMenu)}
                    className="bg-[#28C2A9] text-white px-2 py-1.5 flex items-center justify-center hover:bg-[#35BFA3] transition-colors cursor-pointer"
                    title="Schedule Send"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>

                  {/* Schedule Send Dropdown */}
                  {showScheduleMenu && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setShowScheduleMenu(false)} />
                      <div className="absolute left-0 bottom-11 z-30 bg-white border border-[#E5E6E6] rounded-xl shadow-xl py-2 w-56 animate-in fade-in zoom-in-95 duration-150 text-left">
                        <div className="px-3 py-1.5 border-b border-[#E5E6E6] flex items-center gap-2 text-[11px] font-bold text-[#63716E] uppercase tracking-wider">
                          <Clock className="h-3.5 w-3.5 text-[#35BFA3]" /> Schedule Send
                        </div>
                        {[
                          { label: "Tomorrow morning", time: "8:00 AM" },
                          { label: "Tomorrow afternoon", time: "1:00 PM" },
                          { label: "Monday morning", time: "8:00 AM" },
                          { label: "Custom time...", time: "Select time" },
                        ].map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              showToast(`Message scheduled for ${item.label} (${item.time})`);
                              setShowScheduleMenu(false);
                              handleCloseComposeModal(false);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between text-xs transition-colors cursor-pointer"
                          >
                            <span className="font-medium text-[#203430]">{item.label}</span>
                            <span className="text-[10px] text-[#63716E]">{item.time}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Media and Emoji Actions */}
                <div className="flex items-center gap-3 relative">
                  <button
                    id="compose-attach-bottom"
                    type="button"
                    onClick={() => composeFileInputRef.current?.click()}
                    className="text-[#63716E] hover:text-[#35BFA3] transition-colors cursor-pointer p-1 rounded hover:bg-white"
                    title="Attach File"
                  >
                    <Paperclip className="h-5 w-5 shrink-0" />
                  </button>
                  <button
                    id="compose-emoji-bottom"
                    type="button"
                    onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                    className={cn(
                      "text-[#63716E] hover:text-[#35BFA3] transition-colors cursor-pointer p-1 rounded hover:bg-white",
                      showEmojiPicker && "text-[#35BFA3] bg-white"
                    )}
                    title="Insert Emoji"
                  >
                    <Smile className="h-5 w-5 shrink-0" />
                  </button>
                  <button
                    id="compose-image-bottom"
                    type="button"
                    onClick={() => composeImageInputRef.current?.click()}
                    className="text-[#63716E] hover:text-[#35BFA3] transition-colors cursor-pointer p-1 rounded hover:bg-white"
                    title="Attach Image"
                  >
                    <Image className="h-5 w-5 shrink-0" />
                  </button>

                  {/* More Options */}
                  <CardActionMenu
                    open={showMoreOptions}
                    onOpenChange={setShowMoreOptions}
                    vertical
                    title="Compose Options"
                    subtitle="Message formatting & priority"
                    desktopAlign="left"
                    desktopMenuWidthClass="w-52"
                    triggerClassName={cn(
                      "text-[#63716E] hover:text-[#35BFA3] p-1 rounded hover:bg-white",
                      showMoreOptions && "text-[#35BFA3] bg-white"
                    )}
                    iconClassName="h-5 w-5 text-[#63716E]"
                    actions={[
                      {
                        label: isHighPriority ? "Remove High Priority" : "Mark High Priority",
                        icon: <AlertOctagon className="h-4 w-4" />,
                        tone: "primary",
                        onClick: () => {
                          setIsHighPriority(!isHighPriority);
                          showToast(isHighPriority ? "Priority normalized" : "Flagged as High Priority");
                        },
                      },
                      {
                        label: "Save as Draft",
                        icon: <FileText className="h-4 w-4" />,
                        onClick: handleSaveAsDraft,
                      },
                      {
                        label: "Insert Team Signature",
                        icon: <Users className="h-4 w-4" />,
                        onClick: () => {
                          setComposeBody(prev => prev + "\n\nBest regards,\nTeamHub HR Operations");
                          showToast("Inserted team signature");
                        },
                      },
                    ]}
                  />

                  {/* Emoji Picker Popover */}
                  {showEmojiPicker && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setShowEmojiPicker(false)} />
                      <div className="absolute left-6 bottom-11 z-30 bg-white border border-[#E5E6E6] rounded-xl shadow-xl p-3 w-64 animate-in fade-in zoom-in-95 duration-150">
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                          <span className="text-[12px] font-bold text-[#203430]">Insert Emoji</span>
                          <button 
                            type="button"
                            onClick={() => setShowEmojiPicker(false)}
                            className="text-[#63716E] hover:text-[#203430] p-0.5 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-6 gap-1.5 text-lg">
                          {["👍", "🙌", "😊", "✅", "💼", "🚀", "❤️", "👏", "🎉", "📝", "📅", "🤝", "🔥", "💡", "⚡", "✨", "📌", "⭐"].map(emoji => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                setComposeBody(prev => prev + emoji);
                                setShowEmojiPicker(false);
                              }}
                              className="h-8 w-8 flex items-center justify-center hover:bg-slate-100 rounded cursor-pointer transition-colors"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Discard Draft Button */}
              <button
                id="compose-action-discard"
                type="button"
                onClick={() => handleCloseComposeModal(true)}
                className="p-1.5 hover:bg-slate-200/60 rounded-lg shrink-0 transition-colors cursor-pointer"
                title="Discard Draft"
              >
                <Trash2 className="h-4.5 w-4.5 text-[#63716E] hover:text-[#203430] transition-colors shrink-0" />
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Floating Interactive Toast Container */}
      <div 
        id="compose-toast-container" 
        className="fixed bottom-16 sm:bottom-6 right-4 sm:right-6 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => (
          <div 
            key={toast.id}
            id={`toast-elem-${toast.id}`}
            className="pointer-events-auto bg-[#191c1d] text-[#ffffff] px-4 py-3 rounded-xl shadow-xl border border-slate-750/30 flex items-center justify-between gap-4 animate-in slide-in-from-bottom-3 fade-in duration-200"
          >
            <span className="text-[12px] font-semibold tracking-wide font-sans leading-relaxed">{toast.message}</span>
            <button 
              onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
              className="text-slate-400 hover:text-white shrink-0 bg-transparent border-none outline-none cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <MobileQuickActionBar
        actions={
          activeEmail
            ? [
                {
                  id: "inbox-reply",
                  label: "Reply",
                  icon: <Reply className="h-3.5 w-3.5" />,
                  variant: "forest",
                  onClick: handleReplyClick,
                },
                {
                  id: "inbox-back",
                  label: "Inbox",
                  icon: <InboxIcon className="h-3.5 w-3.5" />,
                  variant: "neutral",
                  badge: unreadInboxCount,
                  onClick: () => setActiveEmailId(null),
                },
                {
                  id: "inbox-compose",
                  label: "Compose",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  variant: "neutral",
                  onClick: handleOpenNewMessage,
                },
              ]
            : [
                {
                  id: "inbox-compose",
                  label: "Compose",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  variant: "forest",
                  onClick: handleOpenNewMessage,
                },
                {
                  id: "inbox-list",
                  label: "Inbox",
                  icon: <InboxIcon className="h-3.5 w-3.5" />,
                  variant: "neutral",
                  badge: unreadInboxCount,
                  onClick: () => {
                    setCurrentCategory("Inbox");
                    setSelectedLabel(null);
                    setFilterReadStatus("all");
                    setActiveEmailId(null);
                  },
                },
                {
                  id: "inbox-unread",
                  label: filterReadStatus === "unread" ? "Show All" : "Unread",
                  icon: <CheckCheck className="h-3.5 w-3.5" />,
                  variant: "neutral",
                  onClick: () => {
                    setFilterReadStatus(prev => prev === "unread" ? "all" : "unread");
                    setActiveEmailId(null);
                  },
                },
              ]
        }
      />
    </AppLayout>
  );
}
