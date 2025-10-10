/* eslint-disable no-undef */
import React, { useEffect, useMemo, useReducer } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import CustomerSidebar from "../common/CustomerSidebar";
import CustomerTopNavbarForDashboard from "../common/CustomerTopNavbarForDashboard";
import LoadingSpinner from "../common/LoadingSpinner";
import {
  Users,
  Pause,
  Play,
  RefreshCw,
  XCircle,
  CheckCircle,
  Bell,
  Eye,
  Send,
  Paperclip,
  Mail,
  Phone,
  Home,
  Settings,
  BarChart3,
  MessageSquare,
} from "lucide-react";
import { agentAPI, queueAPI, ticketAPI } from "../../config/api";
import { useAuth } from "../../contexts/AuthContext";
import { useSocket } from "../../contexts/SocketContext";
import { agentDashboardReducer, initialAgentDashboardState } from "../../reducers/dashboardReducers";

/* ------------------------------ HELPERS ------------------------------ */
const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
const timeStr = (d) => `${pad(d.getHours() % 12 || 12)}:${pad(d.getMinutes())} ${d.getHours() >= 12 ? "PM" : "AM"}`;
const minsAgo = (iso) => {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  return diff < 60 ? `${diff}m` : `${Math.floor(diff / 60)}h ${diff % 60}m`;
};
const fmtDateTime = (d) => `${d.toLocaleDateString()} • ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/* ------------------------------ SMALL UI ------------------------------ */
const Modal = ({ open, onClose, title, children, wide }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute inset-0 grid place-items-center p-4">
        <div className={`w-[min(${wide ? "980px" : "600px"},calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl`}>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-semibold">{title}</h3>
            <button className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100" onClick={onClose}>
              ✕
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
};

/* ------------------------------ BADGES ------------------------------ */
const badge = {
  base: "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
  waiting: "bg-slate-100 text-slate-700 border-slate-200",
  active: "bg-blue-50 text-blue-700 border-blue-200",
  assigned: "bg-indigo-50 text-indigo-700 border-indigo-200",
  in_progress: "bg-amber-50 text-amber-700 border-amber-200",
  resolved: "bg-cyan-50 text-cyan-700 border-cyan-200",
  closed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
};
const statusList = ["waiting", "active", "assigned", "in_progress", "resolved", "closed", "cancelled"];

/* ================================ MAIN ================================ */
export default function AgentDashboard() {


  const { socket } = useSocket();
  const { user } = useAuth();
  const [state, dispatch] = useReducer(agentDashboardReducer, initialAgentDashboardState);
  const {
    queues,
    currentCounter,
    agents,
    baseQueue,
    currentTicket,
    loading,
    ui,
    pagination,
    modals,
    selectedTicket,
    formData,
    now,
  } = state;
  const { page, pageSize } = pagination;

  // Ensure visibleQueue is derived correctly (move this up before any function uses it)
  // Show tickets that are not closed, cancelled, or resolved, and are not assigned
  const visibleQueue = useMemo(() => {
    console.log("Base Queue:", baseQueue);
    console.log("Current Counter:", currentCounter);

    const queue = baseQueue.filter(
      (ticket) =>
        ["waiting", "active", "assigned", "in_progress"].includes(ticket.status) &&
        (!currentCounter || ticket.queueId === currentCounter.id) &&
        (ticket.assigneeId == null || ticket.status === "waiting" || ticket.status === "active")
    );
    console.log("Visible Queue:", queue);

    // Sort by createdAt (oldest first) to ensure FIFO
    return queue.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }, [baseQueue, currentCounter]);

  // Debug: Log state to trace data flow
  console.log('Current state:', { queues, currentCounter, visibleQueueLength: baseQueue.length, page, pageSize });


  // Load initial data (useCallback for stable reference)
  const loadInitialData = React.useCallback(async () => {
    console.log('Starting loadInitialData');
    dispatch({ type: 'SET_LOADING', key: 'queues', value: true });
    try {
      const [agentsResponse, ticketsResponse, queuesResponse] = await Promise.all([
        agentAPI.getAgents(),
        ticketAPI.getTickets(),
        queueAPI.getQueues(),
      ]);
      console.log('API responses:', { agentsResponse, ticketsResponse });
      // Detailed logging for queue API response
      console.log('Raw queuesResponse:', queuesResponse);
      if (!queuesResponse || !queuesResponse.data) {
        console.error('Queue API response is invalid or missing data:', queuesResponse);
        throw new Error('Invalid queue API response');
      }
      console.log('Queue API response data:', queuesResponse.data);
      // Map queue API response to state
      const mappedQueues = queuesResponse.data.map((queue, index) => {
        console.log(`Processing queue ${index + 1}:`, queue);
        if (!queue.id || !queue.name || !queue.sla || !queue.sla.resolutionTimeHours || !queue.agents) {
          console.warn(`Queue ${index + 1} is missing required fields:`, queue);
        }
        return {
          id: queue.id,
          name: queue.name || 'Unnamed Queue',
          description: queue.description || 'No description',
          slaResolutionTime: queue.sla?.resolutionTimeHours || 0,
          agents: queue.agents || [],
          is_online: queue.agents?.includes(user.id) || false,
        };
      });
      console.log('Mapped queues:', mappedQueues);
      dispatch({ type: 'SET_AGENTS', payload: agentsResponse.data || [] });
      dispatch({ type: 'SET_BASE_QUEUE', payload: ticketsResponse.data || [] });
      dispatch({ type: 'SET_HISTORY', payload: ticketsResponse.data });
      dispatch({ type: 'SET_QUEUES', payload: mappedQueues });
      // Set default currentCounter to first queue if available
      if (mappedQueues.length > 0) {
        console.log('Setting default currentCounter:', mappedQueues[0]);
        dispatch({ type: 'SET_CURRENT_COUNTER', payload: mappedQueues[0] });
      } else {
        console.warn('No queues available to set as currentCounter');
      }
    } catch (error) {
      console.error('Error loading agent dashboard data:', error);
      if (error.message === 'Invalid queue API response') {
        console.error('Queue API specific error:', error);
        toast.error('Failed to load queue data');
      } else {
        toast.error('Failed to load dashboard data');
      }
      dispatch({ type: 'SET_AGENTS', payload: [] });
      dispatch({ type: 'SET_BASE_QUEUE', payload: [] });
      dispatch({ type: 'SET_HISTORY', payload: [] });
      dispatch({ type: 'SET_QUEUES', payload: [] });
    } finally {
      dispatch({ type: 'SET_LOADING', key: 'queues', value: false });
      console.log('loadInitialData completed');
    }
  }, [dispatch, user.id]);

  React.useEffect(() => {
    if (user.id) {
      loadInitialData();
    }
  }, [user.id, loadInitialData]);

  useEffect(() => {
    const id = setInterval(() => dispatch({ type: 'SET_NOW', payload: new Date() }), 30_000);
    return () => clearInterval(id);
  }, []);

  /* ------------------------------ Actions ------------------------------ */
  const callNextTicket = React.useCallback(async () => {
    if (!currentCounter) {
      toast.error("No queue selected");
      return;
    }
    if (!currentCounter.is_online) {
      toast.error("Queue is paused");
      return;
    }
    if (visibleQueue.length === 0) {
      toast.error("No tickets in queue");
      return;
    }
    if (currentTicket) {
      toast.error("Please complete or cancel the current ticket");
      return;
    }
    dispatch({ type: 'SET_LOADING', key: 'ticket', value: true });
    const nextTicket = visibleQueue[0];
    try {
      const updatedTicket = await ticketAPI.updateTicket(nextTicket.id, {
        assigneeId: user.id,
        status: "in_progress",
        queueId: currentCounter.id,
      });
      dispatch({
        type: 'SET_BASE_QUEUE',
        payload: baseQueue.map((t) => (t.id === nextTicket.id ? updatedTicket.data : t)),
      });
      dispatch({
        type: 'SET_CURRENT_TICKET',
        payload: {
          id: updatedTicket.data.id,
          ticketNumber: updatedTicket.data.ticketNumber,
          customerName: updatedTicket.data.customerInfo.name,
          status: updatedTicket.data.status,
          queueId: updatedTicket.data.queueId,
        },
      });
      toast.success(`Called ticket ${nextTicket.ticketNumber}`);
    } catch (error) {
      console.error('Error calling next ticket:', error);
      if (error.response?.status === 404) {
        toast.error("Ticket not found");
      } else if (error.response?.status === 400) {
        toast.error("Invalid ticket assignment");
      } else {
        toast.error("Failed to call next ticket");
      }
    } finally {
      dispatch({ type: 'SET_LOADING', key: 'ticket', value: false });
    }
  }, [dispatch, user.id, visibleQueue, currentTicket, currentCounter, baseQueue]);

  const pushToHistory = React.useCallback(({ ticket, status = "closed", resolution_note = "" }) => {
    const assignee = agents.find((a) => a.id === (ticket.assigneeId || ""));
    dispatch({
      type: 'ADD_TO_HISTORY',
      payload: {
        id: ticket.id,
        ticket_number: ticket.ticketNumber,
        customer_name: ticket.customerInfo.name,
        service_type_name: ticket.customerInfo.service,
        status,
        resolved_at: new Date().toISOString(),
        resolution_note,
        assignee_name: assignee ? assignee.name : "—",
        subject: ticket.subject,
        priority: ticket.priority,
      },
    });
  }, [agents, dispatch]);

  const completeCurrentTicket = React.useCallback(async () => {
    if (!currentTicket) return;
    dispatch({ type: 'SET_LOADING', key: 'ticket', value: true });
    try {
      const updatedTicket = await ticketAPI.updateTicket(currentTicket.id, { status: "closed" });
      toast.success(`Completed ticket ${currentTicket.ticketNumber}`);
      const full = baseQueue.find((t) => t.id === currentTicket.id) || {
        id: currentTicket.id,
        ticketNumber: currentTicket.ticketNumber,
        customerInfo: { name: currentTicket.customerName },
        service: currentCounter?.name || "-",
        assigneeId: null,
        subject: "",
        priority: "",
      };
      pushToHistory({ ticket: full, status: "closed" });
      dispatch({
        type: 'SET_BASE_QUEUE',
        payload: baseQueue.map((t) => (t.id === currentTicket.id ? updatedTicket.data : t)),
      });
      dispatch({ type: 'SET_CURRENT_TICKET', payload: null });
    } catch (error) {
      console.error('Error completing ticket:', error);
      toast.error('Failed to complete ticket');
    } finally {
      dispatch({ type: 'SET_LOADING', key: 'ticket', value: false });
    }
  }, [dispatch, currentTicket, baseQueue, currentCounter, pushToHistory]);

  const toggleQueueStatus = React.useCallback(async () => {
    if (!currentCounter) return;
    dispatch({ type: 'SET_LOADING', key: 'queues', value: true });
    try {
      const newStatus = currentCounter.is_online ? "offline" : "online";
      await agentAPI.updateAgentStatus(currentCounter.id, newStatus);
      const updatedQueues = queues.map((q) =>
        q.id === currentCounter.id ? { ...q, is_online: !q.is_online } : q
      );
      dispatch({ type: 'SET_QUEUES', payload: updatedQueues });
      dispatch({ type: 'SET_CURRENT_COUNTER', payload: { ...currentCounter, is_online: !currentCounter.is_online } });
      toast.success(`Queue ${currentCounter.is_online ? "paused" : "resumed"}`);
    } catch (error) {
      console.error('Error updating queue status:', error);
      toast.error('Failed to update queue status');
    } finally {
      dispatch({ type: 'SET_LOADING', key: 'queues', value: false });
    }
  }, [dispatch, currentCounter, queues]);

  const refreshQueue = React.useCallback(async () => {
    if (!currentCounter) return;
    dispatch({ type: 'SET_LOADING', key: 'queue', value: true });
    try {
      const ticketsResponse = await ticketAPI.getTickets();
      dispatch({ type: 'SET_BASE_QUEUE', payload: ticketsResponse.data || [] });
      toast.success("Queue refreshed");
    } catch (error) {
      console.error('Error refreshing queue:', error);
      toast.error('Failed to refresh queue');
    } finally {
      dispatch({ type: 'SET_LOADING', key: 'queue', value: false });
    }
  }, [dispatch, currentCounter]);


  const getStatusBadge = (status) => {
    return badge[status] || badge.open;
  };

  /* ------------------------------ Modal helpers ------------------------------ */
  const openTicket = React.useCallback(async (t) => {
    try {
      const ticketResponse = await ticketAPI.getTicket(t.id);
      const ticketData = ticketResponse.data || t;
      dispatch({ type: 'SET_SELECTED_TICKET', payload: ticketData });
      dispatch({ type: 'SET_FORM_DATA', field: 'statusSel', value: ticketData.status });
      dispatch({ type: 'SET_FORM_DATA', field: 'assigneeSel', value: ticketData.assigneeId || "" });
      dispatch({ type: 'SET_FORM_DATA', field: 'commentText', value: "" });
      dispatch({ type: 'SET_FORM_DATA', field: 'resolutionText', value: "" });
      dispatch({ type: 'SET_MODAL_STATE', modal: 'viewTicket', open: true });
    } catch (error) {
      console.error('Error fetching ticket details:', error);
      toast.error('Failed to load ticket details');
      dispatch({ type: 'SET_SELECTED_TICKET', payload: t });
      dispatch({ type: 'SET_FORM_DATA', field: 'statusSel', value: t.status });
      dispatch({ type: 'SET_FORM_DATA', field: 'assigneeSel', value: t.assigneeId || "" });
      dispatch({ type: 'SET_FORM_DATA', field: 'commentText', value: "" });
      dispatch({ type: 'SET_FORM_DATA', field: 'resolutionText', value: "" });
      dispatch({ type: 'SET_MODAL_STATE', modal: 'viewTicket', open: true });
    }
  }, [dispatch, ticketAPI]);

  const updateSelectedInList = (patch) => {

    dispatch({ type: 'UPDATE_QUEUE_ITEM', payload: { id: selectedTicket.id, updates: patch } });
    dispatch({ type: 'SET_SELECTED_TICKET', payload: { ...selectedTicket, ...patch } });
  };

  const addCommentInternal = (text, by = "Agent") => {
    const c = {
      id: crypto.randomUUID(),
      content: text,
      senderId: user.id,
      senderRole: "agent",
      timestamp: new Date().toISOString(),
    };
    updateSelectedInList({ internalNotes: [...(selectedTicket.internalNotes || []), c] });
  };

  const saveStatus = React.useCallback(async () => {
    const statusValue = formData.statusSel || selectedTicket?.status;
    const resolutionValue = formData.resolutionText || '';
    try {
      const updatedTicket = await ticketAPI.updateTicket(selectedTicket.id, { status: statusValue });
      updateSelectedInList({ status: statusValue });
      dispatch({
        type: 'SET_BASE_QUEUE',
        payload: baseQueue.map((t) => (t.id === selectedTicket.id ? updatedTicket.data : t)),
      });
      if (statusValue === "closed") {
        addCommentInternal(
          resolutionValue.trim() ? `Resolution: ${resolutionValue.trim()}` : `Status changed to "closed"`,
          "Agent"
        );
        pushToHistory({
          ticket: selectedTicket,
          status: "closed",
          resolution_note: resolutionValue.trim() || "",
        });
      } else {
        addCommentInternal(`Status changed to "${statusValue.replace("_", " ")}"`, "Agent");
      }
      toast.success("Status updated");
    } catch (error) {
      console.error('Error updating ticket status:', error);
      toast.error('Failed to update ticket status');
    }
  }, [dispatch, formData, selectedTicket, baseQueue, updateSelectedInList, addCommentInternal, pushToHistory, ticketAPI]);

  const assignAgent = React.useCallback(async () => {
    try {
      const updatedTicket = await ticketAPI.updateTicket(selectedTicket.id, { assigneeId: formData.assigneeSel || null });
      updateSelectedInList({ assigneeId: formData.assigneeSel || null });
      dispatch({
        type: 'SET_BASE_QUEUE',
        payload: baseQueue.map((t) => (t.id === selectedTicket.id ? updatedTicket.data : t)),
      });
      const a = agents.find((x) => x.id === formData.assigneeSel);
      addCommentInternal(`Assigned to ${a ? a.name : "Unassigned"}`, "Agent");
      toast.success("Assignment updated");
    } catch (error) {
      console.error('Error assigning agent:', error);
      toast.error('Failed to assign agent');
    }
  }, [dispatch, selectedTicket, formData, baseQueue, updateSelectedInList, agents, addCommentInternal, ticketAPI]);

  const addComment = React.useCallback(async () => {
    if (!formData.commentText?.trim()) return;
    try {
      await ticketAPI.addInternalNote(selectedTicket.id, { content: formData.commentText.trim() });
      addCommentInternal(formData.commentText.trim());
      dispatch({ type: 'SET_FORM_DATA', field: 'commentText', value: "" });
      toast.success("Comment added");
    } catch (error) {
      console.error('Error adding comment:', error);
      toast.error('Failed to add comment');
    }
  }, [dispatch, formData, selectedTicket, addCommentInternal, ticketAPI]);

  const addAttachment = React.useCallback(async (file) => {
    if (!file) return;
    try {
      const formDataObj = new FormData();
      formDataObj.append('file', file);
      await ticketAPI.addAttachment(selectedTicket.id, formDataObj);
      const att = {
        id: crypto.randomUUID(),
        filename: file.name,
        originalName: file.name,
        size: file.size,
        mimeType: file.type,
        uploadedAt: new Date().toISOString(),
        uploadedBy: user.id,
      };
      updateSelectedInList({ attachments: [...(selectedTicket.attachments || []), att] });
      toast.success("Attachment added");
    } catch (error) {
      console.error('Error adding attachment:', error);
      toast.error('Failed to add attachment');
    }
  }, [selectedTicket, updateSelectedInList, user, ticketAPI]);


  // ...existing code...

  // Ensure avgWait is derived correctly
  const avgWait = useMemo(() => {
    if (visibleQueue.length === 0) return "N/A";
    const totalWait = visibleQueue.reduce((sum, ticket) => {
      const createdAt = new Date(ticket.createdAt).getTime();
      return sum + (Date.now() - createdAt);
    }, 0);
    return `${Math.floor(totalWait / visibleQueue.length / 60000)} mins`;
  }, [visibleQueue]);

  // Ensure pageData is derived correctly
  const pageStart = (state.pagination.page - 1) * state.pagination.pageSize;
  const pageData = useMemo(() => {
    return visibleQueue.slice(pageStart, pageStart + state.pagination.pageSize);
  }, [visibleQueue, pageStart, state.pagination.pageSize]);

  // Ensure totalPages is derived correctly
  const totalPages = Math.max(1, Math.ceil(visibleQueue.length / state.pagination.pageSize));

  // Derived: closedTicketsHistory for closed tickets
  const closedTicketsHistory = useMemo(() => {
    const closedTickets = baseQueue.filter(
      (ticket) => ticket.status === "closed" && (!currentCounter || ticket.queueId === currentCounter.id)
    );
    console.log("Closed Tickets History:", closedTickets);
    return closedTickets;
  }, [baseQueue, currentCounter]);

  if (loading.queues) return <LoadingSpinner text="Loading dashboard..." />;


  return (
    <div className={`min-h-screen w-full bg-slate-50 font-poppins ${ui.collapsed ? "md:pl-20" : "md:pl-72"}`}>
      {/* Sidebar */}
      <CustomerSidebar
        collapsed={ui.collapsed}
        onCollapseToggle={() => dispatch({ type: 'TOGGLE_SIDEBAR' })}
        mobileOpen={ui.mobileOpen}
        onMobileClose={() => dispatch({ type: 'TOGGLE_MOBILE_MENU' })}
        items={[
          { icon: Home, label: "Overview", href: "/agentDashboard" },
      
        ]}
      />

      {/* Topbar */}
      <CustomerTopNavbarForDashboard onOpenSidebarMobile={() => dispatch({ type: 'TOGGLE_MOBILE_MENU' })} />

      {/* Breadcrumb */}
      <div className="mx-4 mt-4 md:mx-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-500">
            <Link to="/" className="hover:underline">
              Home
            </Link>{" "}
            / <span className="font-medium text-slate-900">Agent Dashboard</span>
          </div>
          <div className="text-xs text-slate-500">{timeStr(now)} · Local time</div>
        </div>
      </div>

      {/* Main */}
      <main className="mx-4 mb-10 mt-6 md:mx-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* LEFT: Current Ticket */}
          <section className="space-y-6">

            {/* Queue Picker */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-lg">
              <h3 className="mb-3 text-lg font-semibold">Select Queue</h3>
              <div className="space-y-2">
                {(queues || []).filter((t) => t.agents.includes(user.id)).map((q) => (
                  <button
                    key={q.id}
                    onClick={() => dispatch({ type: 'SET_CURRENT_COUNTER', payload: q })}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${currentCounter?.id === q.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-slate-300"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium text-slate-900">{q.name}</div>
                        <div className="text-xs text-slate-500">{q.description}</div>
                      </div>
                      <span className={`h-3 w-3 rounded-full ${q.is_online ? "bg-emerald-500" : "bg-slate-300"}`} title={q.is_online ? "Online" : "Offline"} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">SLA: {q.slaResolutionTime} hours</div>
                  </button>
                ))}
                {(!queues || queues.length === 0) && (
                  <div className="text-sm text-slate-500">No queues available</div>
                )}
              </div>
            </div>


            {/* Current Ticket */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-lg">
              <h3 className="mb-3 text-lg font-semibold">Current Ticket</h3>
              {currentTicket ? (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                  <div className="text-center">
                    <div className="mb-2 text-3xl font-bold text-indigo-700">{currentTicket.ticketNumber}</div>
                    <div className="mb-4 text-slate-700">{currentTicket.customerName}</div>

                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <button
                          onClick={completeCurrentTicket}
                          disabled={loading.ticket}
                          className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-60"
                        >
                          <span className="inline-flex items-center gap-2">
                            <CheckCircle className="h-4 w-4" /> Complete
                          </span>
                        </button>
                        <button
                          onClick={() => openTicket(currentTicket)}
                          disabled={loading.ticket}
                          className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-60"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Eye className="h-4 w-4" /> View Details
                          </span>
                        </button>
                      </div>
                      <button
                        onClick={() => dispatch({ type: 'SET_CURRENT_TICKET', payload: null })}
                        disabled={loading.ticket}
                        className="w-full rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-60"

                      >
                        <span className="inline-flex items-center gap-2">
                          <XCircle className="h-4 w-4" /> Cancel
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-slate-500">
                  <Bell className="mx-auto mb-3 h-12 w-12 text-slate-300" />
                  No ticket currently being served
                </div>
              )}
            </div>
          </section>

          {/* RIGHT: Controls + Queue Table (with pagination) */}
          <section className="lg:col-span-2 space-y-6">
            {/* Controls */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-lg">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">

                <h3 className="text-lg font-semibold">
                  Queue Controls{currentCounter ? ` — ${currentCounter.name}` : ""}
                </h3>
                {/* {currentCounter && (
                  <button
                    onClick={toggleQueueStatus}
                    disabled={loading.queues}
                    className={`rounded-xl border px-3 py-2 text-sm shadow-sm transition
                    ${currentCounter.is_online
                        ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {currentCounter.is_online ? (
                        <>
                          <Pause className="h-4 w-4" /> Pause Queue
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" /> Resume Queue
                        </>
                      )}
                    </span>
                  </button>
                )} */}

              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  onClick={callNextTicket}

                  disabled={loading.ticket || visibleQueue.length === 0 || !currentCounter?.is_online || currentTicket}

                  className="flex-1 rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white shadow transition hover:opacity-90 disabled:opacity-60"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell className="h-5 w-5" />
                    Call Next Ticket
                    {visibleQueue.length > 0 && (
                      <span className="ml-2 rounded bg-white/20 px-2 py-0.5 text-xs">{visibleQueue.length} waiting</span>
                    )}
                  </span>
                </button>
                <div className="flex items-center gap-2">
                  <select
                    value={pageSize}
                    onChange={(e) => dispatch({ type: 'SET_PAGE_SIZE', payload: parseInt(e.target.value || 5) })}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {[5, 7, 10, 15, 20].map((n) => (
                      <option key={n} value={n}>
                        {n}/page
                      </option>
                    ))}
                  </select>
                  <button

                    onClick={refreshQueue}

                    disabled={loading.queue}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm transition hover:bg-slate-50"
                  >
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className={`h-4 w-4 ${loading.queue ? "animate-spin" : ""}`} />
                      Refresh
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Queue table */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-lg">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-lg font-semibold">Queue</h3>
                <div className="text-xs text-slate-500">
                  {visibleQueue.length} total · Avg wait {avgWait}
                </div>
              </div>

              {loading.queue ? (
                <div className="flex justify-center py-8">
                  <LoadingSpinner size="sm" text="Loading queue..." />
                </div>
              ) : visibleQueue.length > 0 ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="border-b text-slate-500">
                          <th className="p-3 text-left">Ticket</th>
                          <th className="p-3 text-left">Customer</th>
                          <th className="p-3 text-left">Subject</th>
                          <th className="p-3">Priority</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Waiting</th>
                          {/* <th className="p-3">Assignee</th> */}
                          <th className="p-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageData.map((t, index) => {
                          const assignee = agents.find((a) => a.id === t.assigneeId);
                          const isTop = index === 0 && page === 1;
                          return (
                            <tr key={t.id} className={`border-b last:border-0 ${isTop ? "bg-indigo-50" : ""}`}>
                              <td className="p-3 font-medium text-slate-900">{t.ticketNumber}</td>
                              <td className="p-3">
                                <div className="font-medium">{t.customerInfo?.name || 'Unknown'}</div>
                                <div className="text-xs text-slate-500">{t.customerInfo?.email || 'N/A'}</div>
                              </td>
                              <td className="p-3">{t.subject}</td>
                              <td className="p-3 text-center">{t.priority}</td>
                              <td className="p-3 text-center">
                                <span className={`${badge.base} ${getStatusBadge(t.status)}`}>
                                  {t.status.replace("_", " ")}
                                </span>
                              </td>
                              <td className="p-3 text-center">{minsAgo(t.createdAt)}</td>
                              {/* <td className="p-3 text-center">
                                {assignee ? `${assignee.first_name} ${assignee.last_name}` : "—"} 
                                {t.assigneeId}
                              </td> */}
                              <td className="p-3">
                                <div className="flex items-center justify-center">
                                  <button
                                    onClick={() => openTicket(t)}
                                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-sm hover:bg-slate-50"
                                    title="View ticket"
                                  >
                                    <Eye className="h-4 w-4" /> View
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination controls */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-500">
                      Page <span className="font-medium">{page}</span> of <span className="font-medium">{totalPages}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => dispatch({ type: 'SET_PAGE', payload: Math.max(1, page - 1) })}
                        disabled={page === 1}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm shadow-sm disabled:opacity-50"
                      >
                        ← Prev
                      </button>
                      <button
                        onClick={() => dispatch({ type: 'SET_PAGE', payload: Math.min(totalPages, page + 1) })}
                        disabled={page === totalPages}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm shadow-sm disabled:opacity-50"
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-slate-500">
                  <Users className="mx-auto mb-3 h-12 w-12 text-slate-300" />
                  {currentCounter ? "No tickets match the selected queue" : "Please select a queue"}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* ===== Ticket History ===== */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-lg">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-semibold">My Ticket History</h3>
            <div className="text-xs text-slate-500">{(closedTicketsHistory || []).length} total</div>
          </div>

          {(closedTicketsHistory || []).length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="p-3 text-left">Ticket</th>
                    <th className="p-3 text-left">Customer</th>
                    <th className="p-3 text-left">Subject</th>
                    <th className="p-3">Priority</th>
                    <th className="p-3">Status</th>
                    {/*  
                    <th className="p-3">Resolved At</th>
                    <th className="p-3 text-left">Resolution Note</th>
                    <th className="p-3">Assignee</th>*/}
                  </tr>
                </thead>
                <tbody>
                  {(closedTicketsHistory || []).map((h) => (
                    <tr key={h.id} className="border-b last:border-0">
                      <td className="p-3 font-medium text-slate-900">{h.ticketNumber}</td>
                      <td className="p-3">{h.customerInfo.name}</td>
                      <td className="p-3">{h.subject}</td>
                      <td className="p-3 text-center">{h.priority}</td>
                      <td className="p-3 text-center">
                        <span className={`${badge.base} ${badge[h.status] || badge.closed}`}>
                          {h.status.replace("_", " ")}
                        </span>
                      </td>
                      {/*
                      <td className="p-3 text-center">{fmtDateTime(new Date(h.resolved_at))}</td>
                      <td className="p-3">{h.resolution_note || "—"}</td>
                      <td className="p-3 text-center">{h.assignee_name || "—"}</td>*/}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-slate-500">
              <Users className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              No processed tickets yet
            </div>
          )}
        </div>
      </main>

      {/* Ticket Details Modal */}
      <Modal
        open={modals.viewTicket && !!selectedTicket}
        onClose={() => dispatch({ type: 'SET_MODAL_STATE', modal: 'viewTicket', open: false })}
        title={`Ticket • ${selectedTicket?.ticketNumber}`}
        wide
      >
        {selectedTicket && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
            {/* Left: details & comments */}
            <div className="md:col-span-3 space-y-4">
              {/* Ticket Details */}
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-semibold text-slate-900">{selectedTicket.customerInfo.name}</div>
                  <span className={`${badge.base} ${getStatusBadge(selectedTicket.status)}`}>
                    {selectedTicket.status.replace("_", " ")}
                  </span>
                </div>
                <div className="mb-3">
                  <div className="text-sm font-medium">{selectedTicket.subject}</div>
                  <div className="text-sm text-slate-600">{selectedTicket.description}</div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">Service</div>
                    <div className="font-medium">{selectedTicket.customerInfo.service}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">Priority</div>
                    <div className="font-medium">{selectedTicket.priority}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">Created</div>
                    <div className="font-medium">{fmtDateTime(new Date(selectedTicket.createdAt))}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">Due Date</div>
                    <div className="font-medium">{fmtDateTime(new Date(selectedTicket.dueDate))}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">SLA Breached</div>
                    <div className="font-medium">{selectedTicket.slaBreached ? "Yes" : "No"}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">Tags</div>
                    <div className="flex flex-wrap gap-1">
                      {(selectedTicket.tags || []).map((tag) => (
                        <span key={tag} className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-700">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-1 text-xs text-slate-500">Contact</div>
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4" />
                      <span className="truncate">{selectedTicket.customerInfo.email}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs">
                      <Phone className="h-3.5 w-3.5" />
                      <span>{selectedTicket.customerInfo.phone}</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-1 text-xs text-slate-500">Location</div>
                    <div className="flex items-center gap-2">
                      <Home className="h-4 w-4" />
                      <span>
                        {selectedTicket.customerInfo.city}, {selectedTicket.customerInfo.country}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs">
                      <Home className="h-3.5 w-3.5" />
                      <span>{selectedTicket.customerInfo.store}</span>
                    </div>
                  </div>

                  {/* <div className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-1 text-xs text-slate-500">Assignee</div>
                    <div className="flex items-center gap-2">
                      <select
                        className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                        value={formData.assigneeSel || ""}
                        onChange={(e) => dispatch({ type: 'SET_FORM_DATA', field: 'assigneeSel', value: e.target.value })}
                      >
                        <option value="">Unassigned</option>
                        {(agents || []).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.first_name} {a.last_name}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={assignAgent}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs shadow-sm hover:bg-slate-50"
                      >
                        Assign
                      </button>
                    </div>
                  </div> */}
{/* 
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-1 text-xs text-slate-500">BPF Stage</div>
                    <div className="font-medium">
                      {(selectedTicket.bpfStages || []).find((s) => s.status === "active")?.name || "—"}
                    </div>
                  </div> */}
                </div>
              </div>

              {/* Messages */}
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-semibold">Customer Messages</div>
                  <span className="text-xs text-slate-500">{selectedTicket.messages?.length || 0} total</span>
                </div>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {(selectedTicket.messages || []).map((m) => (
                    <div key={m.id} className="rounded-xl bg-slate-50 p-2 text-sm">
                      <div className="mb-0.5 flex items-center justify-between text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5" /> {m.senderRole}
                        </span>
                        <span>{fmtDateTime(new Date(m.timestamp))}</span>
                      </div>
                      <div>{m.content}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Internal Notes */}
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-semibold">Internal Notes</div>
                  <span className="text-xs text-slate-500">{selectedTicket.internalNotes?.length || 0} total</span>
                </div>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {(selectedTicket.internalNotes || []).map((c) => (
                    <div key={c.id} className="rounded-xl bg-slate-50 p-2 text-sm">
                      <div className="mb-0.5 flex items-center justify-between text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5" /> {c.senderRole}
                        </span>
                        <span>{fmtDateTime(new Date(c.timestamp))}</span>
                      </div>
                      <div>{c.content}</div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <div className="group flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2">
                    <input
                      value={formData.commentText || ""}
                      onChange={(e) => dispatch({ type: 'SET_FORM_DATA', field: 'commentText', value: e.target.value })}
                      placeholder="Add an internal note…"
                      className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                    />
                  </div>
                  <button
                    onClick={addComment}
                    disabled={!formData.commentText?.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-black px-3 py-2 text-xs font-semibold text-white shadow disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </div>
            </div>

            {/* Right: status, attachments, quick resolve */}
            <div className="md:col-span-2 space-y-4">
              {/* Status + resolution */}
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 font-semibold">Status</div>
                <div className="flex items-center gap-2">
                  <select
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                    value={formData.statusSel || selectedTicket?.status || ""}
                    onChange={(e) => dispatch({ type: 'SET_FORM_DATA', field: 'statusSel', value: e.target.value })}
                  >
                    {statusList.map((s) => (
                      <option key={s} value={s}>
                        {s.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={saveStatus}
                    className="rounded-xl bg-black px-3 py-2 text-sm font-semibold text-white shadow hover:opacity-90"
                  >
                    Update
                  </button>
                </div>

                {(formData.statusSel || selectedTicket?.status) === "closed" && (
                  <div className="mt-3">
                    <label className="mb-1 block text-sm font-medium text-slate-800">Resolution note (optional)</label>
                    <textarea
                      value={formData.resolutionText || ""}
                      onChange={(e) => dispatch({ type: 'SET_FORM_DATA', field: 'resolutionText', value: e.target.value })}
                      rows={3}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                      placeholder="What solved the issue?"
                    />
                    <p className="mt-1 text-xs text-slate-500">This will be logged in internal notes and in history.</p>
                  </div>
                )}
              </div>

              {/* Attachments */}
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-semibold">Attachments</div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-sm hover:bg-slate-50">
                    <Paperclip className="h-3.5 w-3.5" />
                    Add file
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && addAttachment(e.target.files[0])}
                    />
                  </label>
                </div>
                <div className="space-y-2">
                  {(selectedTicket.attachments || []).length > 0 ? (
                    selectedTicket.attachments.map((f) => (
                      <div key={f.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-2 text-sm">
                        <div className="truncate">{f.filename}</div>
                        <span className="text-xs text-slate-500">{Math.round((f.size || 0) / 1024)} KB</span>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">No attachments yet</div>
                  )}
                </div>
              </div>

              {/* Quick resolve */}
              <div className="rounded-2xl border border-slate-200 p-4">
                <button
                  onClick={() => {
                    dispatch({ type: 'SET_FORM_DATA', field: 'statusSel', value: "closed" });
                    saveStatus();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:opacity-90"
                >
                  <CheckCircle className="h-4 w-4" />
                  Mark as Resolved
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}