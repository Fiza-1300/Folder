
import { useMemo, useState, useRef } from "react";
import {
  Store, LayoutDashboard, Receipt, Users, Package,
  Handshake, BarChart3, Settings, CircleHelp, Mic,
  Bell, ChevronDown, TrendingUp, Wallet, CreditCard,
  ShoppingCart, ArrowUpRight, Plus, Search,
  CheckCircle2, Clock3, MessageSquare, ArrowRight,
  X, Sparkles, History, IndianRupee
} from "lucide-react";
import "./App.css";

const navigation = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Transactions", icon: Receipt },
  { name: "Customer Records", icon: Users },
  { name: "Inventory", icon: Package },
  { name: "Baaki Manager", icon: Handshake },
  { name: "Reports", icon: BarChart3 },
  { name: "Settings", icon: Settings },
  { name: "Help & Support", icon: CircleHelp },
];

const initialTransactions = [
  { id: 1, customer: "Mamta", item: "Blue Jeans", amount: 500, status: "Pending", family: "Sharma", date: "Today, 10:24 AM" },
  { id: 2, customer: "Aarohi", item: "Medium Shirt", amount: 300, status: "Pending", family: "Sharma", date: "Today, 10:18 AM" },
  { id: 3, customer: "Rahul", item: "Formal Shirt", amount: 800, status: "Paid", family: "Verma", date: "Today, 09:45 AM" },
  { id: 4, customer: "Neha", item: "Kurti", amount: 350, status: "Paid", family: "Gupta", date: "Yesterday" },
];

const initialInventory = [
  { name: "Blue Jeans", size: "32", stock: 8 },
  { name: "White Shirt", size: "L", stock: 14 },
  { name: "Black T-Shirt", size: "M", stock: 3 },
  { name: "Denim Jacket", size: "XL", stock: 0 },
];

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL || "http://127.0.0.1:5000";

async function callBackend(path, options) {
  const response = await fetch(`${BACKEND_URL}${path}`, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string" ? data.detail : "Request failed."
    );
  }
  return data;
}

// Returns the chosen customer_id, or null if cancelled or invalid.
function chooseCustomer(data) {
  const list = data.candidates.map((c, i) => `${i + 1}. ${c.label}`).join("\n");
  const answer = window.prompt(`${data.clarification_question}\n${list}\nType the number:`);
  return data.candidates[Number(answer) - 1]?.customer_id ?? null;
}

const formatMoney = (amount) =>
  new Intl.NumberFormat("en-IN").format(amount);

function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [transactions, setTransactions] = useState(initialTransactions);
  const [inventory, setInventory] = useState(initialInventory);
  const [modal, setModal] = useState(null);
  const [draft, setDraft] = useState(null);
  const [savedTransaction, setSavedTransaction] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceStage, setVoiceStage] = useState("idle");
  const [transcript, setTranscript] = useState("");
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const savingRef = useRef(false);

  const [clarificationQuestion, setClarificationQuestion] = useState("");
  const [apiError, setApiError] = useState("");
  const [conversations, setConversations] = useState([
    {
      id: 1,
      user: "Show pending baaki.",
      assistant: "You have pending payments in your shop.",
      time: "Earlier"
    }
  ]);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");
  const [form, setForm] = useState({
    customer: "",
    item: "",
    amount: "",
    family: "",
  });

  const pendingTotal = useMemo(
    () =>
      transactions
        .filter((t) => t.status === "Pending")
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions]
  );

  const customerNames = [
    ...new Set(transactions.map((t) => t.customer)),
  ];

  const pendingCount = transactions.filter(
    (t) => t.status === "Pending"
  ).length;

  const showToast = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3000);
  };

  const openAction = (type) => {
    setForm({ customer: "", item: "", amount: "", family: "" });
    setModal(type);
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    const amount = Number(form.amount);

    if (!form.customer.trim() || !Number.isFinite(amount) || amount <= 0) {
      showToast("Please enter a customer and a valid amount.");
      return;
    }

    if (modal === "baaki") {
      const newTransaction = {
        id: Date.now(),
        customer: form.customer.trim(),
        item: form.item.trim() || "Not specified",
        amount,
        status: "Pending",
        family: form.family.trim() || "Not assigned",
        date: "Just now",
      };

      setTransactions((old) => [newTransaction, ...old]);
      showToast("Baaki transaction recorded successfully!");
    }

    if (modal === "payment") {
      let remainingPayment = amount;

      setTransactions((old) =>
        old.map((transaction) => {
          if (
            transaction.customer.toLowerCase() ===
            form.customer.trim().toLowerCase() &&
            transaction.status === "Pending" &&
            remainingPayment > 0
          ) {
            const paidAmount = Math.min(
              remainingPayment,
              transaction.amount
            );
            remainingPayment -= paidAmount;
            const balance = transaction.amount - paidAmount;

            return {
              ...transaction,
              amount: balance,
              status: balance === 0 ? "Paid" : "Pending",
            };
          }
          return transaction;
        })
      );

      showToast("Payment update processed in demo data.");
    }

    setModal(null);
  };

  const handleVoiceClick = async () => {
    // Clicking the mic again stops the current recording.
    if (voiceStage === "listening") {
      mediaRecorderRef.current?.stop();
      return;
    }

    if (voiceStage !== "idle") return;

    try {
      setApiError("");
      setClarificationQuestion("");

      setDraft(null);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        setListening(false);
        setVoiceStage("processing");

        stream.getTracks().forEach((track) => track.stop());

        try {
          const audioBlob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });

          console.log("Audio MIME type:", recorder.mimeType);
          console.log("Audio size:", audioBlob.size);
          console.log("Audio chunks:", audioChunksRef.current.length);

          const formData = new FormData();

          formData.append("audio", audioBlob, "recording.webm");
          formData.append("language", "en");

          console.log("Audio file:", formData.get("audio"));
          console.log("Audio file type:", formData.get("audio")?.type);
          console.log("Audio file size:", formData.get("audio")?.size);
          console.log("Language:", formData.get("language"));

          const response = await fetch(
            `${import.meta.env.VITE_API_BASE_URL}/api/voice/interpret`,
            {
              method: "POST",
              body: formData,
            }
          );

          const responseText = await response.text();
          console.log("REACT API RAW RESPONSE:", responseText);

          let result;
          try {
            result = JSON.parse(responseText);
          } catch {
            throw new Error(
              `API returned non-JSON response (HTTP ${response.status}): ${responseText || "empty response"
              }`
            );
          }

          if (!response.ok) {
            throw new Error(result.detail || `Request failed: ${response.status}`);
          }

          setTranscript(result.transcript || "");

          if (result.needs_clarification) {
            setClarificationQuestion(
              result.clarification_question || "Please repeat that."
            );
            setVoiceStage("clarifying");
            return;
          }

          if (result.intent === "ADD_CREDIT") {
            setDraft({
              id: Date.now(),
              customer: result.customer_name,
              item: result.item_name,
              amount: result.amount,
              status: "Pending",
              family: "Not assigned",
              date: "Just now",
            });
            setVoiceStage("confirming");
            return;
          }

          if (result.intent === "GET_BALANCE") {
            const name = encodeURIComponent(result.customer_name);
            let data = await callBackend(`/balance?customer_name=${name}`);
            if (data.reason === "DUPLICATE_NAME") {
              const id = chooseCustomer(data);
              if (id !== null) {
                data = await callBackend(`/balance?customer_id=${id}`);
              }
            }
            setClarificationQuestion(
              data.success
                ? `${data.customer_name} ka baaki: ₹${formatMoney(data.customer_balance_due)}` +
                  (data.family_balance_due === null
                    ? ""
                    : ` (family: ₹${formatMoney(data.family_balance_due)})`)
                : data.clarification_question
            );
            setVoiceStage("clarifying");
            return;
          }

          setClarificationQuestion("I couldn't identify that request.");
          setVoiceStage("clarifying");
        } catch (error) {
          setApiError(error.message);
          setVoiceStage("idle");
        }
      };

      recorder.start();
      setListening(true);
      setVoiceStage("listening");
    } catch (error) {
      setApiError(
        error.name === "NotAllowedError"
          ? "Please allow microphone access in your browser."
          : error.message
      );
      setVoiceStage("idle");
    }
  };

  const addInventoryItem = () => {
    const name = window.prompt("Enter product name:");
    if (!name || !name.trim()) return;

    const size = window.prompt("Enter size (or type Any):", "Any");
    if (size === null) return;

    setInventory((old) => [
      ...old,
      { name: name.trim(), size: size.trim() || "Any", stock: 0 },
    ]);
    showToast("Product added to inventory.");
  };

  const customerBalances = customerNames.map((name) => {
    const records = transactions.filter((t) => t.customer === name);
    return {
      name,
      family: records[0]?.family || "Not assigned",
      pending: records
        .filter((t) => t.status === "Pending")
        .reduce((sum, t) => sum + t.amount, 0),
      count: records.length,
    };
  });

  const familyBalances = Object.values(
    transactions.reduce((groups, transaction) => {
      const family = transaction.family;
      if (!groups[family]) {
        groups[family] = { family, amount: 0, members: new Set() };
      }
      if (transaction.status === "Pending") {
        groups[family].amount += transaction.amount;
      }
      groups[family].members.add(transaction.customer);
      return groups;
    }, {})
  );


  const saveTransaction = async () => {
    if (!draft || savingRef.current) return;
    savingRef.current = true; // blocks double clicks
    setApiError("");

    const body = {
      intent: "ADD_CREDIT",
      customer_name: draft.customer,
      item_name: draft.item,
      amount: draft.amount,
      payment_status: "PENDING",
      request_id: `web-${draft.id}`,
    };
    const send = () =>
      callBackend("/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    let data;
    try {
      data = await send();
      if (data.reason === "NEW_CUSTOMER") {
        if (!window.confirm(data.clarification_question)) return;
        body.create_customer = true;
        data = await send();
      } else if (data.reason === "DUPLICATE_NAME") {
        const id = chooseCustomer(data);
        if (id === null) return;
        body.customer_id = id;
        data = await send();
      }
      if (!data.success) throw new Error("Transaction was not saved.");
    } catch (error) {
      setApiError(`Not saved: ${error.message}`);
      return;
    } finally {
      savingRef.current = false;
    }

    const userMessage =
      transcript ||
      `${draft.customer} ne ${draft.amount} rupaye ki ${draft.item} udhaar li hai.`;

    const assistantMessage =
      `${data.customer_name} ka ₹${formatMoney(draft.amount)} save kar diya. ` +
      `Total baaki: ₹${formatMoney(data.customer_balance_due)}.`;

    setTransactions((old) => [draft, ...old]);
    setSavedTransaction(draft);

    setConversations((old) => [
      {
        id: Date.now(),
        user: userMessage,
        assistant: assistantMessage,
        time: "Just now"
      },
      ...old
    ]);

    setDraft(null);
    setListening(false);
    setVoiceStage("saved");

    showToast("Transaction saved successfully!");

    setTimeout(() => {
      setVoiceStage("idle");
      setTranscript("");
    }, 3000);
  };


  const filteredTransactions = transactions.filter((t) =>
    `${t.customer} ${t.item} ${t.status}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  function StatusBadge({ status }) {
    return (
      <span className={`status-badge ${status.toLowerCase()}`}>
        {status}
      </span>
    );
  }

  function TransactionList({ records }) {
    if (records.length === 0) {
      return <p className="empty-state">No transactions found.</p>;
    }

    return (
      <div className="transaction-list">
        {records.map((t) => (
          <div className="transaction-row" key={t.id}>
            <div className="customer-avatar">
              {t.customer.charAt(0).toUpperCase()}
            </div>
            <div className="transaction-person">
              <strong>{t.customer}</strong>
              <span>{t.item} · {t.family}</span>
            </div>
            <div className="transaction-value">
              <strong>₹{formatMoney(t.amount)}</strong>
              <StatusBadge status={t.status} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  function Dashboard() {
    return (
      <>
        <section className="welcome-section">
          <div>
            <p className="eyebrow">YOUR SHOP DASHBOARD</p>
            <h1>Good morning, Shopkeeper! 👋</h1>
            <p className="subtitle">
              Let's grow your business together with DukaanSaathi.
            </p>
          </div>
          <div className="shop-status">
            <span className="green-dot" /> Shop Active
          </div>
        </section>

        <section className="stats-grid">
          <div className="stat-card sales-card">
            <div className="stat-icon"><TrendingUp /></div>
            <div>
              <p>Today's Sales</p>
              <h2>₹8,450</h2>
              <span className="stat-note">Sample data</span>
            </div>
          </div>

          <div className="stat-card baaki-card">
            <div className="stat-icon"><Wallet /></div>
            <div>
              <p>Pending Baaki</p>
              <h2>₹{formatMoney(pendingTotal)}</h2>
              <span className="stat-note">{pendingCount} pending entries</span>
            </div>
          </div>

          <div className="stat-card customers-card">
            <div className="stat-icon"><Users /></div>
            <div>
              <p>Total Customers</p>
              <h2>{customerNames.length}</h2>
              <span className="stat-note">Recorded customers</span>
            </div>
          </div>
        </section>

        <div className="dashboard-grid">
          <div className="main-column">
            <section className="voice-panel">
              <div className="voice-copy">
                <span className="voice-label">
                  <Mic size={16} /> Voice Assistant
                </span>
                <h2>Speak. Manage. Grow. ✨</h2>
                <p>Your personal AI assistant for shop management.</p>
                <ul className="voice-benefits">
                  <li><CheckCircle2 /> Record sales & baaki</li>
                  <li><CheckCircle2 /> Check payments</li>
                  <li><CheckCircle2 /> Get business insights</li>
                </ul>
              </div>

              <div className="voice-control">
                <button
                  className={`mic-button ${listening ? "is-listening" : ""}`}
                  onClick={handleVoiceClick}
                  aria-label="Toggle voice assistant preview"
                >
                  <Mic size={42} />
                </button>
                <strong>{listening ? "Listening..." : "Tap to Speak"}</strong>
                <span>Hindi · English · Hinglish</span>
              </div>

              <div className="shopkeeper-illustration" aria-hidden="true">
                🧑🏻‍💼
              </div>
            </section>

            {(voiceStage !== "idle" || draft) && (
              <section className="voice-feedback panel">

                {voiceStage === "listening" && (
                  <div className="voice-message">
                    <Mic size={25} />
                    <h3>Listening to you...</h3>
                    <p>Please speak your transaction clearly.</p>
                  </div>
                )}

                {voiceStage === "processing" && (
                  <div className="voice-message">
                    <Sparkles size={25} />
                    <h3>Understanding your words...</h3>
                    <p>Processing your voice command.</p>
                  </div>
                )}

                {voiceStage === "clarifying" && (
                  <div className="voice-message">
                    <h3>One more detail</h3>

                    <p>
                      <strong>You said:</strong>{" "}
                      {transcript || "Transcript was not returned by the API."}
                    </p>

                    <p>{clarificationQuestion}</p>

                    <button
                      className="primary-button"
                      onClick={() => {
                        setTranscript("");
                        setClarificationQuestion("");
                        setVoiceStage("idle");
                      }}
                    >
                      Try again
                    </button>
                  </div>
                )}





                {voiceStage === "confirming" && draft && (
                  <>
                    <h3>Review your transaction</h3>

                    <div className="transcript-box">
                      <small>You said:</small>
                      <p>"{transcript}"</p>
                    </div>

                    <div className="review-details">
                      <p>Customer: <strong>{draft.customer}</strong></p>
                      <p>Product: <strong>{draft.item}</strong></p>
                      <p>Amount: <strong>₹{formatMoney(draft.amount)}</strong></p>
                      <p>Status: <strong>Pending (Baaki)</strong></p>
                      <p>Family: <strong>{draft.family}</strong></p>
                    </div>

                    <div className="review-actions">
                      <button
                        className="primary-button"
                        onClick={saveTransaction}
                      >
                        <CheckCircle2 size={17} />
                        Confirm & Save
                      </button>

                      <button
                        className="cancel-review"
                        onClick={() => {
                          setDraft(null);
                          setTranscript("");
                          setVoiceStage("idle");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {voiceStage === "saved" && (
                  <div className="voice-message success-message">
                    <CheckCircle2 size={28} />
                    <h3>Transaction saved successfully!</h3>
                    {savedTransaction ? (
                      <p>{savedTransaction.customer}'s ₹{formatMoney(savedTransaction.amount)} baaki has been recorded.</p>
                    ) : (
                      <p>The baaki has been recorded.</p>
                    )}
                  </div>
                )}

              </section>
            )}
            {apiError && <p role="alert">{apiError}</p>}



            <section className="quick-actions panel">
              <div className="section-heading">
                <h3><Sparkles size={20} /> What would you like to do?</h3>
              </div>

              <div className="actions-grid">
                <button onClick={() => openAction("baaki")} className="action-card action-blue">
                  <span><Plus /></span>
                  <div><strong>Record Baaki</strong><small>Add credit sale</small></div>
                </button>

                <button onClick={() => openAction("payment")} className="action-card action-green">
                  <span><Wallet /></span>
                  <div><strong>Record Payment</strong><small>Update payment</small></div>
                </button>

                <button onClick={() => setActivePage("Customer Records")} className="action-card action-purple">
                  <span><Users /></span>
                  <div><strong>Customer Records</strong><small>View customers</small></div>
                </button>

                <button onClick={() => setActivePage("Inventory")} className="action-card action-orange">
                  <span><Package /></span>
                  <div><strong>Check Inventory</strong><small>View stock</small></div>
                </button>
              </div>
            </section>

            <section className="conversation-panel panel">
              <div className="section-heading">
                <h3><MessageSquare size={19} /> Your Voice History</h3>
                <span className="text-link">
                  {conversations.length} conversations
                </span>
              </div>

              {conversations.map((conversation) => (
                <div key={conversation.id} className="conversation-group">

                  <div className="conversation-entry user-entry">
                    <div className="chat-avatar">F</div>
                    <div>
                      <strong>You</strong>
                      <p>"{conversation.user}"</p>
                    </div>
                    <time>{conversation.time}</time>
                  </div>

                  <div className="conversation-entry assistant-entry">
                    <div className="chat-avatar assistant-avatar">D</div>
                    <div>
                      <strong>DukaanSaathi</strong>
                      <p>{conversation.assistant}</p>
                    </div>
                    <time>{conversation.time}</time>
                  </div>

                </div>
              ))}
            </section>
          </div>

          <aside className="right-column">
            <section className="panel activity-panel">
              <div className="section-heading">
                <h3>Recent Activity</h3>
                <span className="text-link">Today</span>
              </div>
              <div className="activity-entry">
                <span className="activity-icon green"><CheckCircle2 /></span>
                <div><strong>Payment Received</strong><p>Rahul · ₹800</p></div>
                <small>Today</small>
              </div>
              <div className="activity-entry">
                <span className="activity-icon orange"><Wallet /></span>
                <div><strong>Baaki Updated</strong><p>Mamta · ₹500</p></div>
                <small>Today</small>
              </div>
              <div className="activity-entry">
                <span className="activity-icon blue"><ShoppingCart /></span>
                <div><strong>New Sale</strong><p>Neha · Kurti ₹350</p></div>
                <small>Yesterday</small>
              </div>
              <div className="activity-entry">
                <span className="activity-icon purple"><Mic /></span>
                <div><strong>Voice Command</strong><p>"Show pending baaki"</p></div>
                <small>Today</small>
              </div>
            </section>

            <section className="insight-card">
              <span><BarChart3 size={22} /> Business Insights</span>
              <h3>Your shop at a glance</h3>
              <p>Keep an eye on pending payments and customer activity.</p>
              <button onClick={() => setActivePage("Reports")}>
                View Reports <ArrowRight size={15} />
              </button>
            </section>

            <section className="panel recent-panel">
              <div className="section-heading">
                <h3>Recent Transactions</h3>
                <button className="text-link" onClick={() => setActivePage("Transactions")}>
                  View All <ArrowRight size={15} />
                </button>
              </div>
              <TransactionList records={transactions.slice(0, 4)} />
            </section>
          </aside>
        </div>
      </>
    );
  }

  function OtherPage() {
    if (activePage === "Customer Records") {
      return (
        <section className="panel page-panel">
          <div className="section-heading">
            <div><h2>Customer Records</h2><p className="subtitle">Individual and family balances</p></div>
            <Search size={20} />
          </div>
          <div className="customer-grid">
            {customerBalances.map((customer) => (
              <article className="customer-card" key={customer.name}>
                <div className="customer-avatar">{customer.name[0]}</div>
                <h3>{customer.name}</h3>
                <p>{customer.family} family</p>
                <strong>₹{formatMoney(customer.pending)}</strong>
                <small>Pending balance · {customer.count} records</small>
              </article>
            ))}
          </div>
          <h3 className="subheading">Family-level Baaki</h3>
          <TransactionList records={transactions.filter((t) => t.status === "Pending")} />
          {familyBalances.map((family) => (
            <div className="family-row" key={family.family}>
              <strong>{family.family}</strong>
              <span>{family.members.size} members</span>
              <b>₹{formatMoney(family.amount)}</b>
            </div>
          ))}
        </section>
      );
    }

    if (activePage === "Transactions" || activePage === "Baaki Manager") {
      const records = activePage === "Baaki Manager"
        ? transactions.filter((t) => t.status === "Pending")
        : filteredTransactions;

      return (
        <section className="panel page-panel">
          <div className="section-heading">
            <div><h2>{activePage}</h2><p className="subtitle">Search and review shop transactions</p></div>
            <button className="primary-button" onClick={() => openAction("baaki")}><Plus size={17} /> Add Baaki</button>
          </div>
          <div className="search-box">
            <Search size={18} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer or item..." />
          </div>
          <TransactionList records={records} />
        </section>
      );
    }

    if (activePage === "Inventory") {
      return (
        <section className="panel page-panel">
          <div className="section-heading">
            <div><h2>Inventory</h2><p className="subtitle">Manage products and available stock</p></div>
            <button className="primary-button" onClick={addInventoryItem}><Plus size={17} /> Add Product</button>
          </div>
          {inventory.map((item) => (
            <div className="inventory-row" key={`${item.name}-${item.size}`}>
              <div className="customer-avatar"><Package size={19} /></div>
              <div className="transaction-person"><strong>{item.name}</strong><span>Size: {item.size}</span></div>
              <b>{item.stock} in stock</b>
              <StatusBadge status={item.stock === 0 ? "Pending" : "Paid"} />
            </div>
          ))}
        </section>
      );
    }

    if (activePage === "Reports") {
      return (
        <section className="panel page-panel">
          <h2>Business Reports</h2>
          <p className="subtitle">A quick overview of your shop's sample data.</p>
          <div className="stats-grid report-stats">
            <div className="stat-card"><p>Today's sales</p><h2>₹8,450</h2></div>
            <div className="stat-card"><p>Total pending</p><h2>₹{formatMoney(pendingTotal)}</h2></div>
            <div className="stat-card"><p>Pending entries</p><h2>{pendingCount}</h2></div>
          </div>
        </section>
      );
    }

    return (
      <section className="panel page-panel">
        <h2>{activePage}</h2>
        <p className="subtitle">
          {activePage === "Settings"
            ? "Manage your shop profile and preferences."
            : "Get help using your DukaanSaathi assistant."}
        </p>
      </section>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <div className="brand-icon"><Store size={27} /></div>
          <h2>DukaanSaathi</h2>
          <p>Your Business. Your Voice.</p>
        </div>

        <nav className="side-navigation">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.name}
                className={`nav-item ${activePage === item.name ? "active" : ""}`}
                onClick={() => {
                  setActivePage(item.name);
                  setSearch("");
                }}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="robot-avatar">🤖</div>
          <strong>Your Voice Business Partner</strong>
          <span>Always here to help ♥</span>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="mobile-brand"><Store size={21} /> DukaanSaathi</div>
          <div className="topbar-spacer" />
          <span className="shop-status"><span className="green-dot" /> Shop Active</span>
          <button className="icon-button" aria-label="Notifications"><Bell size={19} /><i>2</i></button>
          <button className="profile-button">F <ChevronDown size={14} /></button>
        </header>

        <main className="page-content">
          {activePage === "Dashboard" ? <Dashboard /> : <OtherPage />}
        </main>
      </div>

      {toast && <div className="toast-message">{toast}</div>}

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <form className="transaction-modal" onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()}>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">DUKAANSAATHI</p>
                <h2>{modal === "baaki" ? "Record New Baaki" : "Record Payment"}</h2>
              </div>
              <button type="button" className="close-button" onClick={() => setModal(null)}><X /></button>
            </div>

            <label>
              Customer name
              <input
                autoFocus
                value={form.customer}
                onChange={(e) => setForm({ ...form, customer: e.target.value })}
                placeholder="Enter customer name"
              />
            </label>

            {modal === "baaki" && (
              <>
                <label>
                  Product / item
                  <input
                    value={form.item}
                    onChange={(e) => setForm({ ...form, item: e.target.value })}
                    placeholder="e.g. Blue Jeans"
                  />
                </label>
                <label>
                  Family name (optional)
                  <input
                    value={form.family}
                    onChange={(e) => setForm({ ...form, family: e.target.value })}
                    placeholder="e.g. Sharma"
                  />
                </label>
              </>
            )}

            <label>
              Amount (₹)
              <input
                type="number"
                min="1"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="Enter amount"
              />
            </label>

            <button className="primary-button modal-submit" type="submit">
              <CheckCircle2 size={18} />
              {modal === "baaki" ? "Save Baaki" : "Update Payment"}
            </button>
            <p className="modal-note">This is frontend demo data until the team backend is connected.</p>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;
