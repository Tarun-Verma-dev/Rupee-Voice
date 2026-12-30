import { StatusBar } from "expo-status-bar";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { File as ExpoFile } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import * as Speech from "expo-speech";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { CATEGORY_COLORS, getMonthlyDashboardData } from "./src/dashboardData.js";
import { getPeriodRange } from "./src/expenseDates.js";
import { parseExpenseTranscript } from "./src/expenseParser.js";
import {
  buildCsv,
  findSpendingLeaks,
  getCategoryBudgetWarnings,
  getMonthlySpendAnswer,
} from "./src/extras.js";
import { parsePaymentTranscript } from "./src/paymentParser.js";
import { getDueReminders, getNextDueDate } from "./src/reminders.js";
import {
  cleanSpeechText,
  detectSpokenLanguage,
  getSpeechLanguageForReply,
} from "./src/speech.js";
import { API_BASE_URL, apiRequest } from "./src/api.js";
import {
  getDailyCheckInPrompt,
  upsertDailyCheckIn,
} from "./src/dailyCheckIn.js";

const COLORS = {
  background: "#f5f7f4",
  surface: "#ffffff",
  green: "#277451",
  greenDark: "#1d5e40",
  greenPale: "#e8f1e9",
  ink: "#1d2923",
  muted: "#78827b",
  line: "#e5ebe4",
  red: "#ad493c",
  amber: "#a16b20",
};
const CATEGORY_NAMES = Object.keys(CATEGORY_COLORS);
const PRIMARY_BUDGET_CATEGORIES = [
  "Food & drink",
  "Groceries",
  "Transport",
  "Bills",
];
const STORAGE_KEYS = {
  expenses: "voiceMoneyExpenses",
  payments: "voiceMoneyPayments",
  monthlyBudget: "voiceMoneyMonthlyBudget",
  categoryBudgets: "voiceMoneyCategoryBudgets",
  reminders: "voiceMoneyScheduledNotifications",
  notificationsEnabled: "voiceMoneyNotificationsEnabled",
  dailyCheckIns: "voiceMoneyDailyCheckIns",
};
const PUSH_DEVICE_ID_KEY = "voiceMoneyPushDeviceId";
const PUSH_DEVICE_SECRET_KEY = "voiceMoneyPushDeviceSecret";
const SPLASH_MIN_DURATION_MS = 2000;
const NAV_ITEMS = [
  { id: "dashboard", en: "Home", hi: "होम", icon: "home-outline", activeIcon: "home" },
  { id: "expenses", en: "Expenses", hi: "खर्च", icon: "receipt-outline", activeIcon: "receipt" },
  { id: "payments", en: "Payments", hi: "भुगतान", icon: "calendar-outline", activeIcon: "calendar" },
  { id: "me", en: "Me", hi: "मैं", icon: "person-outline", activeIcon: "person" },
];

function getCategoryIcon(category = "") {
  const value = category.toLowerCase();
  if (value.includes("food")) return "restaurant-outline";
  if (value.includes("grocer")) return "cart-outline";
  if (value.includes("transport")) return "car-outline";
  if (value.includes("bill")) return "receipt-outline";
  if (value.includes("health")) return "medkit-outline";
  if (value.includes("shop")) return "bag-outline";
  return "pricetag-outline";
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function localDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function dateFromString(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatDate(value, language, options = {}) {
  if (!value) return "";
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...options,
  }).format(dateFromString(value));
}

function safeParse(value, fallback) {
  if (!value) return fallback;
  return JSON.parse(value);
}

function isCheckInSkipAnswer(value) {
  return /^(?:skip|none|nothing|no|nah|n\/a|नहीं|कुछ नहीं|कोई नहीं|कुछ नहीं है)$/i.test(
    value.trim()
  );
}

function isValidLocalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return localDateString(dateFromString(value)) === value;
}

function TextLabel({ children, style }) {
  return <Text style={[styles.label, style]}>{children}</Text>;
}

function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function Button({
  children,
  onPress,
  secondary = false,
  danger = false,
  disabled = false,
  style,
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        danger && styles.buttonDanger,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
        style,
      ]}
    >
      {typeof children === "string" ? (
        <Text
          style={[
            styles.buttonText,
            secondary && styles.buttonSecondaryText,
            danger && styles.buttonDangerText,
          ]}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  multiline = false,
  style,
}) {
  return (
    <View style={[styles.field, style]}>
      {label ? <TextLabel>{label}</TextLabel> : null}
      <TextInput
        accessibilityLabel={label || placeholder}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#a0aaa2"
        keyboardType={keyboardType}
        multiline={multiline}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}

function App() {
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const { height: windowHeight } = useWindowDimensions();
  const compactDashboard = windowHeight < 740;
  const breathingAnimation = useRef(new Animated.Value(0)).current;
  const walletCashAnimation = useRef(new Animated.Value(0)).current;
  const recorderState = useAudioRecorderState(recorder, 150);
  const recordTimer = useRef(null);
  const recordingRef = useRef(false);
  const recordingIntent = useRef("expense");
  const speechDetectedRef = useRef(false);
  const silenceStartedAtRef = useRef(null);
  const [page, setPage] = useState("dashboard");
  const [language, setLanguage] = useState("hi-IN");
  const [expenses, setExpenses] = useState([]);
  const [payments, setPayments] = useState([]);
  const [monthlyBudget, setMonthlyBudget] = useState("");
  const [categoryBudgets, setCategoryBudgets] = useState({});
  const [budgetInputs, setBudgetInputs] = useState({});
  const [categoryBudgetModalVisible, setCategoryBudgetModalVisible] =
    useState(false);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState("default");
  const [remotePushStatus, setRemotePushStatus] = useState("inactive");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [manualText, setManualText] = useState("");
  const [expenseDrafts, setExpenseDrafts] = useState([]);
  const [paymentDrafts, setPaymentDrafts] = useState([]);
  const [expenseView, setExpenseView] = useState("week");
  const [periodAnchor, setPeriodAnchor] = useState(() =>
    localDateString(new Date())
  );
  const [monthlyBudgetInput, setMonthlyBudgetInput] = useState("");
  const [coachQuestion, setCoachQuestion] = useState("");
  const [coachMessages, setCoachMessages] = useState([]);
  const [coachVoiceActive, setCoachVoiceActive] = useState(false);
  const [coachVoicePhase, setCoachVoicePhase] = useState("idle");
  const coachVoiceActiveRef = useRef(false);
  const cancelRecordingRef = useRef(false);
  const pageRef = useRef(page);
  pageRef.current = page;
  const [voiceList, setVoiceList] = useState([]);
  const [initialized, setInitialized] = useState(false);
  const [reminderRefresh, setReminderRefresh] = useState(0);

  useEffect(() => {
    const breathing = Animated.loop(
      Animated.sequence([
        Animated.timing(breathingAnimation, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(breathingAnimation, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    breathing.start();
    return () => breathing.stop();
  }, [breathingAnimation]);

  useEffect(() => {
    if (initialized) return undefined;
    const cashLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(walletCashAnimation, {
          toValue: 1,
          duration: 1300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(350),
        Animated.timing(walletCashAnimation, {
          toValue: 0,
          duration: 1,
          useNativeDriver: true,
        }),
        Animated.delay(250),
      ])
    );
    cashLoop.start();
    return () => cashLoop.stop();
  }, [initialized, walletCashAnimation]);

  const isHindi = language === "hi-IN";
  const copy = useMemo(
    () =>
      isHindi
        ? {
            greeting: "आपके पैसों का हिसाब",
            tagline: "आपका पैसा, आपकी बातों में",
            addEntry: "जोड़ें",
            profile: "मेरी प्रोफ़ाइल",
            demoAccount: "डेमो अकाउंट",
            demoUser: "Rupee User",
            demoEmail: "demo.user@example.com",
            accountNote: "अकाउंट सेटिंग्स जल्द आ रही हैं।",
            openCoach: "AI सलाहकार खोलें",
            monthSpend: "इस महीने का खर्च",
            budget: "मासिक बजट",
            category: "श्रेणी के अनुसार",
            daily: "पिछले सात दिन",
            cancel: "रद्द करें",
            leaks: "बार-बार के छोटे खर्च",
            expenses: "खर्च",
            payments: "आने वाले भुगतान",
            coach: "AI सलाहकार",
            rupeeVoice: "Rupee Voice",
            rupeeVoiceAction: "बात करें",
            rupeeVoiceIntro:
              "बटन दबाकर रोज़ का चेक-इन शुरू करें। Rupee सवाल आवाज़ में पूछेगा; आप जवाब लिख सकते हैं। ऐप बंद होने पर यह नहीं सुनता।",
            activateRupeeVoice: "आज का चेक-इन शुरू करें",
            startAnotherCheckIn: "नया चेक-इन शुरू करें",
            dailyCheckInPlaceholder: "अपना जवाब लिखें…",
            sendCheckInAnswer: "जवाब भेजें",
            saveCheckInExpenses: "खर्च सेव करें",
            saveCheckInBill: "बिल सेव करें",
            skipCheckInEntries: "अभी नहीं",
            checkInSaved: "चेक-इन इस डिवाइस पर सेव हो गया।",
            checkInNoAmount:
              "कोई खर्च की रकम नहीं मिली, इसलिए कुछ सेव नहीं हुआ। खर्च बाद में जोड़ सकते हैं।",
            checkInBillDate:
              "बिल नहीं जोड़ा: रकम के साथ देय तारीख भी लिखें, जैसे 12 तारीख।",
            checkInNoBill:
              "बिल की पूरी जानकारी नहीं मिली। इसे भुगतान पेज से जोड़ सकते हैं।",
            checkInHistory: "पिछले चेक-इन",
            checkInHistoryEmpty: "पूरा किया हुआ चेक-इन यहाँ दिखेगा।",
            checkInPendingExpenses: (count, total) =>
              `${count} खर्च मिले, कुल ${formatCurrency(total)}। इन्हें सेव करें?`,
            checkInPendingBills: (count) =>
              `${count} बिल मिले। इन्हें भुगतान में जोड़ें?`,
            checkInBillSaved:
              "बिल सेव हो गया। सूचना पाने के लिए भुगतान रिमाइंडर चालू करें।",
            speakExpense: "खर्च या भुगतान बोलें",
            record: "बोलना शुरू करें",
            stop: "रिकॉर्डिंग रोकें",
            transcribing: "Sarvam से लिख रहे हैं…",
            transcript: "आपकी बात",
            review: "जाँचें",
            manual: "या खर्च लिखें",
            textPlaceholder: "जैसे: चाय पर 20 रुपये",
            addText: "टेक्स्ट जोड़ें",
            saveExpenses: "खर्च सेव करें",
            savePayments: "भुगतान सेव करें",
            noExpenses: "अभी कोई खर्च नहीं। बोलकर या लिखकर जोड़ें।",
            noPayments: "बोलकर बिल, रिचार्ज या EMI जोड़ें।",
            due: "देय",
            dueDate: "देय तारीख",
            amount: "रकम (₹)",
            item: "किस चीज़ का खर्च?",
            paymentName: "भुगतान का नाम",
            recurring: "हर महीने दोहराएँ",
            delete: "हटाएँ",
            today: "आज",
            week: "सप्ताह",
            month: "महीना",
            total: "कुल खर्च",
            ask: "अपने खर्च के बारे में पूछें",
            askPlaceholder: "जैसे: इस महीने कितना खर्च हुआ?",
            send: "पूछें",
            answer: "जवाब आवाज़ में सुनाया जाएगा।",
            alerts: "भुगतान रिमाइंडर चालू करें",
            alertsOn: "भुगतान रिमाइंडर चालू हैं",
            listen: "रिमाइंडर सुनें",
            export: "CSV साझा करें",
            loading: "लोड हो रहा है…",
            setBudget: "बजट सेव करें",
            categoryBudget: "श्रेणी के बजट",
            saveBudgets: "श्रेणी बजट सेव करें",
            all: "सब",
            permission: "सूचना की अनुमति दें",
            noHindiVoice: "इस डिवाइस में हिंदी वॉइस नहीं मिली। डिवाइस सेटिंग में Hindi Text-to-speech इंस्टॉल करें।",
            privacy: "ऑडियो लिखित करने के लिए Sarvam को भेजा जाएगा।",
            repeat: "दोहराव",
            notificationDenied: "सेटिंग्स में नोटिफिकेशन अनुमति दें।",
            remoteActive: "रिमोट रिमाइंडर सर्वर से सिंक हैं।",
            remoteSyncing: "रिमोट रिमाइंडर सिंक हो रहे हैं…",
            remoteNeedsBuild: "रिमोट पुश के लिए EAS development build चाहिए; लोकल रिमाइंडर चालू हैं।",
            remoteNeedsProject: "रिमोट पुश सेट करने के लिए EAS project ID जोड़ें।",
            remoteUnsupported: "इस डिवाइस पर रिमोट पुश उपलब्ध नहीं है; लोकल रिमाइंडर चालू हैं।",
            remoteError: "रिमोट सिंक नहीं हो सका; लोकल रिमाइंडर चालू हैं।",
            dueSoon: "जल्द देय",
          }
        : {
            greeting: "Your money, at a glance",
            tagline: "your money, in your words",
            addEntry: "Add",
            profile: "My profile",
            demoAccount: "Demo account",
            demoUser: "Rupee User",
            demoEmail: "demo.user@example.com",
            accountNote: "Account settings are coming soon.",
            openCoach: "Open AI Coach",
            monthSpend: "Spent this month",
            budget: "Monthly budget",
            category: "By category",
            daily: "Last seven days",
            cancel: "Cancel",
            leaks: "Small repeated spends",
            expenses: "Expenses",
            payments: "Upcoming payments",
            coach: "AI Coach",
            rupeeVoice: "Rupee Voice",
            rupeeVoiceAction: "Talk",
            rupeeVoiceIntro:
              "Tap to start a daily check-in. Rupee speaks each prompt; type your answers. It does not listen while the app is closed.",
            activateRupeeVoice: "Start today's check-in",
            startAnotherCheckIn: "Start another check-in",
            dailyCheckInPlaceholder: "Type your answer...",
            sendCheckInAnswer: "Send answer",
            saveCheckInExpenses: "Save expenses",
            saveCheckInBill: "Save bill",
            skipCheckInEntries: "Not now",
            checkInSaved: "Your check-in is saved on this device.",
            checkInNoAmount:
              "I couldn't find an expense amount, so nothing was saved. You can add it later.",
            checkInBillDate:
              "I didn't add that bill. Include its due date, for example the 12th.",
            checkInNoBill:
              "I couldn't find complete bill details. You can add it from Payments.",
            checkInHistory: "Recent check-ins",
            checkInHistoryEmpty: "Completed check-ins will appear here.",
            checkInPendingExpenses: (count, total) =>
              `I found ${count} expenses totaling ${formatCurrency(total)}. Save them?`,
            checkInPendingBills: (count) =>
              `I found ${count} bills. Add them to Payments?`,
            checkInBillSaved:
              "The bill is saved. Enable payment reminders if you'd like notifications.",
            speakExpense: "Say an expense or payment",
            record: "Start recording",
            stop: "Stop recording",
            transcribing: "Transcribing with Sarvam…",
            transcript: "Your words",
            review: "Review entries",
            manual: "Or type an entry",
            textPlaceholder: "e.g. Chai 20 rupees",
            addText: "Use text",
            saveExpenses: "Save expenses",
            savePayments: "Save payments",
            noExpenses: "No expenses yet. Add one by voice or text.",
            noPayments: "Add a bill, recharge, or EMI by voice.",
            due: "Due",
            dueDate: "Due date",
            amount: "Amount (₹)",
            item: "What was it?",
            paymentName: "Payment name",
            recurring: "Repeat monthly",
            delete: "Delete",
            today: "Day",
            week: "Week",
            month: "Month",
            total: "Total spent",
            ask: "Ask about your spending",
            askPlaceholder: "e.g. How much did I spend this month?",
            send: "Ask",
            answer: "Answers are spoken aloud.",
            alerts: "Enable payment reminders",
            alertsOn: "Payment reminders enabled",
            listen: "Hear reminders",
            export: "Share CSV",
            loading: "Loading…",
            setBudget: "Save budget",
            categoryBudget: "Category budgets",
            saveBudgets: "Save category budgets",
            all: "All",
            permission: "Allow notifications",
            noHindiVoice: "No Hindi voice is installed. Add Hindi text-to-speech in device settings.",
            privacy: "Audio is sent to Sarvam for transcription.",
            repeat: "Repeat",
            notificationDenied: "Allow notifications in system settings.",
            remoteActive: "Remote reminders are synced with the server.",
            remoteSyncing: "Syncing remote reminders…",
            remoteNeedsBuild: "Remote push needs an EAS development build; local reminders remain active.",
            remoteNeedsProject: "Add the EAS project ID to enable remote push.",
            remoteUnsupported: "Remote push is unavailable on this device; local reminders remain active.",
            remoteError: "Remote sync failed; local reminders remain active.",
            dueSoon: "Due soon",
          },
    [isHindi]
  );

  useEffect(() => {
    let active = true;
    let splashTimeout;
    const splashStartedAt = Date.now();
    async function loadLocalData() {
      try {
        const values = await AsyncStorage.multiGet(Object.values(STORAGE_KEYS));
        if (!active) return;
        const stored = Object.fromEntries(values);
        const storedExpenses = safeParse(stored[STORAGE_KEYS.expenses], []);
        const storedPayments = safeParse(stored[STORAGE_KEYS.payments], []);
        const storedCheckIns = safeParse(
          stored[STORAGE_KEYS.dailyCheckIns],
          []
        );
        const storedCategoryBudgets = safeParse(
          stored[STORAGE_KEYS.categoryBudgets],
          {}
        );
        if (
          !Array.isArray(storedExpenses) ||
          !Array.isArray(storedPayments) ||
          !Array.isArray(storedCheckIns)
        ) {
          throw new Error(
            "Saved expenses, payments, or check-ins are not in a valid format."
          );
        }
        setExpenses(storedExpenses);
        setPayments(storedPayments);
        setDailyCheckInHistory(storedCheckIns);
        setMonthlyBudget(stored[STORAGE_KEYS.monthlyBudget] ?? "");
        setMonthlyBudgetInput(stored[STORAGE_KEYS.monthlyBudget] ?? "");
        setCategoryBudgets(storedCategoryBudgets);
        setBudgetInputs(
          Object.fromEntries(
            Object.entries(storedCategoryBudgets).map(([key, value]) => [
              key,
              String(value),
            ])
          )
        );
        setNotificationEnabled(
          stored[STORAGE_KEYS.notificationsEnabled] === "true"
        );
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? `Couldn't load saved data: ${loadError.message}`
            : "Couldn't load saved data."
        );
      } finally {
        if (active) {
          const remainingDuration = Math.max(
            0,
            SPLASH_MIN_DURATION_MS - (Date.now() - splashStartedAt)
          );
          splashTimeout = setTimeout(() => {
            if (active) setInitialized(true);
          }, remainingDuration);
        }
      }
    }

    loadLocalData();
    return () => {
      active = false;
      if (splashTimeout) clearTimeout(splashTimeout);
    };
  }, []);

  useEffect(() => {
    let active = true;
    Notifications.getPermissionsAsync().then(({ status }) => {
      if (active) setNotificationPermission(status);
    });
    Notifications.setNotificationChannelAsync("payment-reminders", {
      name: "Payment reminders",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 250, 200, 250],
    }).catch((permissionError) => {
      if (active) setError(`Couldn't configure notifications: ${permissionError.message}`);
    });

    const subscription = Notifications.addNotificationReceivedListener(
      (notification) => {
        const data = notification.request.content.data;
        if (typeof data?.speech === "string") {
          speak(data.speech, data.language === "hi-IN" ? "hi-IN" : "en-IN");
        }
      }
    );
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setReminderRefresh((current) => current + 1);
        Notifications.getPermissionsAsync().then(({ status }) => {
          if (active) setNotificationPermission(status);
        });
      }
    });
    Speech.getAvailableVoicesAsync()
      .then((voices) => active && setVoiceList(voices))
      .catch((voiceError) => {
        if (active) {
          setError(
            voiceError instanceof Error
              ? `Couldn't load speech voices: ${voiceError.message}`
              : "Couldn't load speech voices."
          );
        }
      });

    return () => {
      active = false;
      subscription.remove();
      appStateSubscription.remove();
      clearTimeout(recordTimer.current);
    };
  }, []);

  useEffect(() => {
    if (
      !initialized ||
      !notificationEnabled ||
      notificationPermission !== "granted"
    ) {
      setRemotePushStatus("inactive");
      return undefined;
    }

    let active = true;
    async function syncRemotePush() {
      if (Platform.OS === "web" || !Device.isDevice) {
        setRemotePushStatus("unsupported");
        return;
      }
      if (Constants.appOwnership === "expo") {
        setRemotePushStatus("needsBuild");
        return;
      }
      const projectId =
        process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
        Constants.easConfig?.projectId ||
        Constants.expoConfig?.extra?.eas?.projectId;
      if (!projectId) {
        setRemotePushStatus("needsProject");
        return;
      }
      if (payments.length > 100) {
        setRemotePushStatus("error");
        return;
      }

      setRemotePushStatus("syncing");
      try {
        const expoPushToken = (
          await Notifications.getExpoPushTokenAsync({ projectId })
        ).data;
        let deviceId = await SecureStore.getItemAsync(PUSH_DEVICE_ID_KEY);
        let deviceSecret = await SecureStore.getItemAsync(
          PUSH_DEVICE_SECRET_KEY
        );
        if (!deviceId || !deviceSecret) {
          deviceId = Crypto.randomUUID();
          const randomBytes = await Crypto.getRandomBytesAsync(32);
          deviceSecret = Array.from(randomBytes)
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
          await SecureStore.setItemAsync(PUSH_DEVICE_ID_KEY, deviceId);
          await SecureStore.setItemAsync(
            PUSH_DEVICE_SECRET_KEY,
            deviceSecret
          );
        }

        await apiRequest(`/api/push/devices/${deviceId}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            deviceId,
            deviceSecret,
            expoPushToken,
            language,
            timeZone:
              Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
            payments,
          }),
        });
        if (active) setRemotePushStatus("ready");
      } catch (syncError) {
        console.warn(
          "Remote reminder sync failed:",
          syncError instanceof Error ? syncError.message : syncError
        );
        if (active) setRemotePushStatus("error");
      }
    }

    syncRemotePush();
    return () => {
      active = false;
    };
  }, [
    initialized,
    notificationEnabled,
    notificationPermission,
    payments,
    language,
  ]);

  function speak(text, voiceLanguage = language, options = {}) {
    const languagePrefix = voiceLanguage.split("-")[0].toLowerCase();
    const voice = voiceList.find(
      (candidate) =>
        candidate.language?.toLowerCase().split("-")[0] === languagePrefix
    );
    Speech.stop();
    Speech.speak(cleanSpeechText(text), {
      language: voiceLanguage,
      voice: voice?.identifier,
      rate: 0.9,
      onDone: () => {
        options.onDone?.();
      },
      onStopped: () => {
        options.onStopped?.();
      },
      onError: (speechError) => {
        setError(`Speech playback failed: ${speechError.message}`);
        options.onError?.(speechError);
      },
    });
  }

  const saveValue = useCallback(async (key, value) => {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? `Couldn't save data on this device: ${saveError.message}`
          : "Couldn't save data on this device."
      );
      return false;
    }
  }, []);

  async function startRecording(intentOverride) {
    setError("");
    setMessage("");
    setTranscript("");
    cancelRecordingRef.current = false;
    recordingIntent.current =
      typeof intentOverride === "string"
        ? intentOverride
        : pageRef.current === "coach"
          ? "coach"
          : "expense";
    if (recordingIntent.current === "coach" && coachVoiceActiveRef.current) {
      setCoachVoicePhase("listening");
    }
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        throw new Error("Allow microphone access in device settings to record.");
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      speechDetectedRef.current = false;
      silenceStartedAtRef.current = null;
      recorder.record();
      recordingRef.current = true;
      recordTimer.current = setTimeout(() => {
        stopRecording();
      }, 30_000);
    } catch (recordError) {
      if (coachVoiceActiveRef.current) {
        setCoachVoicePhase("idle");
      }
      setError(
        recordError instanceof Error
          ? recordError.message
          : "Couldn't start audio recording."
      );
    }
  }

  async function stopRecording() {
    clearTimeout(recordTimer.current);
    if (!recordingRef.current) return;
    recordingRef.current = false;
    const shouldCancel = cancelRecordingRef.current;
    cancelRecordingRef.current = false;

    if (shouldCancel) {
      try {
        await recorder.stop();
      } catch {
        // Ignore recorder stop errors when cancelling voice mode.
      } finally {
        setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      }
      return;
    }

    const isCoachRecording = recordingIntent.current === "coach";
    if (isCoachRecording && coachVoiceActiveRef.current) {
      setCoachVoicePhase("thinking");
    }
    setBusy(true);
    setError("");
    let keepBusy = false;
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error("No recording was created. Try again.");

      const form = new FormData();
      if (Platform.OS === "web") {
        const recordingResponse = await fetch(uri);
        if (!recordingResponse.ok) {
          throw new Error("Couldn't read the browser audio recording.");
        }
        const recordingBlob = await recordingResponse.blob();
        form.append("file", recordingBlob, "voice-entry.webm");
      } else {
        form.append("file", new ExpoFile(uri));
      }
      const transcribeLanguage = isCoachRecording ? "auto" : language;
      const result = await apiRequest(
        `/api/transcribe?language=${encodeURIComponent(transcribeLanguage)}`,
        { method: "POST", body: form }
      );
      if (isCoachRecording) {
        const spokenQuestion = String(result.transcript ?? "").trim();
        if (!spokenQuestion) {
          if (coachVoiceActiveRef.current) {
            setCoachVoicePhase("idle");
          }
          setMessage(
            isHindi
              ? "आवाज़ साफ़ नहीं थी। फिर से बोलें।"
              : "Didn't catch that. Tap to speak again."
          );
        } else {
          keepBusy = true;
          await askCoach(spokenQuestion, {
            fromVoice: true,
            detectedLanguageCode: result.languageCode ?? null,
          });
        }
      } else {
        setTranscript(result.transcript);
        setMessage(
          isHindi
            ? "आवाज़ लिखित रूप में बदल गई। सेव करने से पहले जाँचें।"
            : "Transcribed. Review the entry before saving."
        );
      }
    } catch (recordError) {
      if (isCoachRecording && coachVoiceActiveRef.current) {
        setCoachVoicePhase("idle");
      }
      setError(
        recordError instanceof Error
          ? recordError.message
          : "Couldn't transcribe this recording."
      );
    } finally {
      if (!keepBusy) {
        setBusy(false);
      }
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(
        (audioError) => {
          setError((current) =>
            current ||
            (audioError instanceof Error
              ? `Couldn't restore audio settings: ${audioError.message}`
              : "Couldn't restore audio settings.")
          );
        }
      );
    }
  }

  function reviewTranscript(value = transcript) {
    const parsedPayments = parsePaymentTranscript(value);
    const parsedExpenses = parseExpenseTranscript(value);
    setPaymentDrafts(
      parsedPayments.map((item, index) => ({
        ...item,
        id: `draft-payment-${Date.now()}-${index}`,
      }))
    );
    setExpenseDrafts(
      parsedExpenses.map((item, index) => ({
        ...item,
        id: `draft-expense-${Date.now()}-${index}`,
      }))
    );
    setError("");
    setMessage(
      parsedPayments.length || parsedExpenses.length
        ? ""
        : isHindi
          ? "रकम नहीं मिली। जैसे “चाय 20 रुपये” या “EMI 8000 हर महीने 5 तारीख को” बोलें।"
          : "No amount found. Try “Chai 20 rupees” or “EMI 8000 every month on the 5th”."
    );
  }

  async function addManualEntry() {
    const value = manualText.trim();
    if (!value) return;
    setTranscript(value);
    setManualText("");
    reviewTranscript(value);
  }

  async function saveExpenseDrafts() {
    const valid = expenseDrafts.filter(
      (draft) =>
        draft.item.trim() &&
        Number.isFinite(Number(draft.amount)) &&
        Number(draft.amount) > 0 &&
        isValidLocalDate(draft.date)
    );
    if (valid.length !== expenseDrafts.length || valid.length === 0) {
      setError("Enter a valid item, positive amount, and date for every expense.");
      return;
    }
    const next = [
      ...valid.map(({ id: _draftId, ...expense }) => ({
        ...expense,
        id: `${Date.now()}-${Math.random()}`,
      })),
      ...expenses,
    ];
    if (!(await saveValue(STORAGE_KEYS.expenses, next))) return;
    setExpenses(next);
    setExpenseDrafts([]);
    setTranscript("");
    setMessage(isHindi ? "खर्च सेव हो गया।" : "Expense saved.");
  }

  async function savePaymentDrafts() {
    const valid = paymentDrafts.filter(
      (draft) =>
        draft.name.trim() &&
        Number.isFinite(Number(draft.amount)) &&
        Number(draft.amount) > 0 &&
        isValidLocalDate(draft.dueDate)
    );
    if (valid.length !== paymentDrafts.length || valid.length === 0) {
      setError("Enter a valid payment name, positive amount, and due date.");
      return;
    }
    const next = [
      ...valid.map(({ id: _draftId, ...payment }) => ({
        ...payment,
        id: `${Date.now()}-${Math.random()}`,
        dueDay: payment.recurring
          ? Number(payment.dueDate.slice(-2))
          : payment.dueDay,
      })),
      ...payments,
    ];
    if (!(await saveValue(STORAGE_KEYS.payments, next))) return;
    setPayments(next);
    setPaymentDrafts([]);
    setTranscript("");
    setMessage(isHindi ? "भुगतान और रिमाइंडर सेव हुए।" : "Payment saved.");
  }

  async function deleteExpense(id) {
    const next = expenses.filter((item) => item.id !== id);
    if (await saveValue(STORAGE_KEYS.expenses, next)) setExpenses(next);
  }

  async function deletePayment(id) {
    const next = payments.filter((item) => item.id !== id);
    if (await saveValue(STORAGE_KEYS.payments, next)) setPayments(next);
  }

  async function saveMonthlyBudget() {
    const value = Number(monthlyBudgetInput);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a monthly budget greater than zero.");
      return;
    }
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.monthlyBudget, String(value));
      setMonthlyBudget(String(value));
      setError("");
      setMessage(isHindi ? "मासिक बजट सेव हुआ।" : "Monthly budget saved.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? `Couldn't save monthly budget: ${saveError.message}`
          : "Couldn't save monthly budget."
      );
    }
  }

  async function saveCategoryBudgets() {
    const next = {};
    for (const [category, value] of Object.entries(budgetInputs)) {
      if (!String(value).trim()) continue;
      const amount = Number(value);
      if (!Number.isFinite(amount) || amount <= 0) {
        setError(`Enter a valid budget for ${category}.`);
        return;
      }
      next[category] = amount;
    }
    if (!(await saveValue(STORAGE_KEYS.categoryBudgets, next))) return;
    setCategoryBudgets(next);
    setMessage(isHindi ? "श्रेणी बजट सेव हुए।" : "Category budgets saved.");
    setError("");
    setCategoryBudgetModalVisible(false);
  }

  async function enableNotifications() {
    try {
      const permission = await Notifications.requestPermissionsAsync();
      setNotificationPermission(permission.status);
      if (!permission.granted) {
        setError(copy.notificationDenied);
        return;
      }
      await AsyncStorage.setItem(STORAGE_KEYS.notificationsEnabled, "true");
      setNotificationEnabled(true);
      setError("");
    } catch (notificationError) {
      setError(
        notificationError instanceof Error
          ? notificationError.message
          : "Couldn't enable notifications."
      );
    }
  }

  useEffect(() => {
    if (!initialized || !notificationEnabled || notificationPermission !== "granted") {
      return undefined;
    }
    let active = true;
    async function schedulePaymentReminders() {
      try {
        const savedIds = safeParse(
          await AsyncStorage.getItem(STORAGE_KEYS.reminders),
          []
        );
        await Promise.all(
          savedIds.map((id) => Notifications.cancelScheduledNotificationAsync(id))
        );
        if (remotePushStatus === "ready") {
          if (active) {
            await AsyncStorage.setItem(
              STORAGE_KEYS.reminders,
              JSON.stringify([])
            );
          }
          return;
        }
        const now = new Date();
        const scheduledIds = [];
        for (const payment of payments) {
          let dueDate = getNextDueDate(payment, now);
          const dueDates = dueDate ? [dueDate] : [];
          if (payment.recurring && payment.dueDay != null && dueDate) {
            const nextStart = dateFromString(dueDate);
            nextStart.setDate(nextStart.getDate() + 1);
            dueDates.push(getNextDueDate(payment, nextStart));
          }
          for (const scheduledDueDate of dueDates) {
            for (const daysBefore of [3, 1, 0]) {
              const due = dateFromString(scheduledDueDate);
              const triggerDate = new Date(
                due.getFullYear(),
                due.getMonth(),
                due.getDate() - daysBefore,
                9,
                0,
                0
              );
              if (triggerDate <= now) continue;
              const reminderDate = localDateString(triggerDate);
              const reminder = getDueReminders(
                [payment],
                reminderDate,
                language
              ).find((item) => item.kind === "payment");
              if (!reminder) continue;
              const identifier = await Notifications.scheduleNotificationAsync({
                content: {
                  title: reminder.title,
                  body: reminder.body,
                  sound: "default",
                  data: { speech: reminder.speech, language },
                },
                trigger: {
                  type: Notifications.SchedulableTriggerInputTypes.DATE,
                  date: triggerDate,
                  channelId: "payment-reminders",
                },
              });
              scheduledIds.push(identifier);
            }
          }
        }
        for (const monthOffset of [0, 1]) {
          const monthEnd = new Date(
            now.getFullYear(),
            now.getMonth() + monthOffset + 1,
            0
          );
          for (const daysBefore of [2, 1, 0]) {
            const triggerDate = new Date(
              monthEnd.getFullYear(),
              monthEnd.getMonth(),
              monthEnd.getDate() - daysBefore,
              9,
              0,
              0
            );
            if (triggerDate <= now) continue;
            const reminder = getDueReminders(
              [],
              localDateString(triggerDate),
              language
            ).find((item) => item.kind === "month-end");
            if (!reminder) continue;
            const identifier = await Notifications.scheduleNotificationAsync({
              content: {
                title: reminder.title,
                body: reminder.body,
                sound: "default",
                data: { speech: reminder.speech, language },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: triggerDate,
                channelId: "payment-reminders",
              },
            });
            scheduledIds.push(identifier);
          }
        }
        if (active) {
          await AsyncStorage.setItem(
            STORAGE_KEYS.reminders,
            JSON.stringify(scheduledIds)
          );
        }
      } catch (scheduleError) {
        if (active) {
          setError(
            scheduleError instanceof Error
              ? `Couldn't schedule payment reminders: ${scheduleError.message}`
              : "Couldn't schedule payment reminders."
          );
        }
      }
    }

    schedulePaymentReminders();
    return () => {
      active = false;
    };
  }, [
    initialized,
    notificationEnabled,
    notificationPermission,
    payments,
    language,
    reminderRefresh,
    remotePushStatus,
  ]);

  function speakCoachReply(replyText, replySpeechLanguage = language) {
    if (coachVoiceActiveRef.current && pageRef.current === "coach") {
      setCoachVoicePhase("speaking");
      speak(replyText, replySpeechLanguage, {
        onDone: () => {
          if (coachVoiceActiveRef.current && pageRef.current === "coach") {
            startRecording("coach");
          } else {
            setCoachVoicePhase("idle");
          }
        },
        onStopped: () => {
          if (!coachVoiceActiveRef.current) {
            setCoachVoicePhase("idle");
          }
        },
        onError: () => {
          stopCoachVoiceSession();
        },
      });
    } else {
      speak(replyText, replySpeechLanguage);
    }
  }

  async function startCoachVoiceSession() {
    Speech.stop();
    coachVoiceActiveRef.current = true;
    setCoachVoiceActive(true);
    await startRecording("coach");
  }

  async function interruptCoachAndListen() {
    Speech.stop();
    await startRecording("coach");
  }

  function stopCoachVoiceSession() {
    coachVoiceActiveRef.current = false;
    setCoachVoiceActive(false);
    setCoachVoicePhase("idle");
    Speech.stop();
    if (recordingRef.current) {
      cancelRecordingRef.current = true;
      stopRecording();
    }
  }

  useEffect(() => {
    if (page !== "coach" && coachVoiceActiveRef.current) {
      stopCoachVoiceSession();
    }
  }, [page]);

  useEffect(() => {
    if (
      !coachVoiceActive ||
      coachVoicePhase !== "listening" ||
      !recorderState.isRecording ||
      !recordingRef.current
    ) {
      return;
    }
    const metering = recorderState.metering;
    if (typeof metering !== "number" || Number.isNaN(metering)) {
      return;
    }
    if (metering > -38) {
      speechDetectedRef.current = true;
      silenceStartedAtRef.current = null;
      return;
    }
    if (speechDetectedRef.current && metering <= -42) {
      const now = Date.now();
      if (silenceStartedAtRef.current === null) {
        silenceStartedAtRef.current = now;
      } else if (now - silenceStartedAtRef.current >= 1400) {
        silenceStartedAtRef.current = null;
        stopRecording();
      }
    }
  }, [
    coachVoiceActive,
    coachVoicePhase,
    recorderState.isRecording,
    recorderState.metering,
  ]);

  async function askCoach(
    overrideQuestion,
    { fromVoice = false, detectedLanguageCode = null } = {}
  ) {
    const rawQuestion =
      typeof overrideQuestion === "string" ? overrideQuestion : coachQuestion;
    const question = rawQuestion.trim();
    if (!question || (busy && !fromVoice)) {
      if (fromVoice) setBusy(false);
      return;
    }
    if (!fromVoice) {
      setCoachQuestion("");
    }
    setError("");
    const replyLanguage = detectSpokenLanguage(
      question,
      detectedLanguageCode,
      language
    );
    const localAnswer =
      replyLanguage === "hi-IN" || replyLanguage === "en-IN"
        ? getMonthlySpendAnswer(question, expenses, new Date(), replyLanguage)
        : null;
    if (localAnswer) {
      const speechLang = getSpeechLanguageForReply(
        localAnswer.text,
        replyLanguage
      );
      setCoachMessages((current) => [
        ...current,
        { role: "user", text: question },
        { role: "assistant", text: localAnswer.text, language: speechLang },
      ]);
      if (fromVoice) setBusy(false);
      speakCoachReply(localAnswer.text, speechLang);
      return;
    }
    setCoachMessages((current) => [...current, { role: "user", text: question }]);
    if (coachVoiceActiveRef.current) {
      setCoachVoicePhase("thinking");
    }
    setBusy(true);
    try {
      const result = await apiRequest("/api/coach", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: question,
          language: replyLanguage,
          expenses,
          payments,
        }),
      });
      const speechLang = getSpeechLanguageForReply(
        result.answer,
        replyLanguage === "hinglish" ? "en-IN" : replyLanguage
      );
      setCoachMessages((current) => [
        ...current,
        { role: "assistant", text: result.answer, language: speechLang },
      ]);
      setBusy(false);
      speakCoachReply(result.answer, speechLang);
    } catch (coachError) {
      if (coachVoiceActiveRef.current) {
        setCoachVoicePhase("idle");
      }
      setError(coachError instanceof Error ? coachError.message : "AI Coach request failed.");
    } finally {
      setBusy(false);
    }
  }

  function startDailyCheckIn() {
    const firstPrompt = getDailyCheckInPrompt(0, language);
    const session = {
      date: localDateString(new Date()),
      step: 0,
      answers: {},
      messages: [{ role: "assistant", text: firstPrompt.question }],
      pending: null,
      active: true,
      completed: false,
    };
    setDailyCheckIn(session);
    setDailyCheckInInput("");
    setError("");
    setMessage("");
    setPage("checkin");
    speak(firstPrompt.question, language);
  }

  async function finishDailyCheckIn(session) {
    const record = {
      date: session.date,
      answers: session.answers,
      completedAt: new Date().toISOString(),
    };
    const nextHistory = upsertDailyCheckIn(dailyCheckInHistory, record);
    setDailyCheckInSaving(true);
    try {
      if (!(await saveValue(STORAGE_KEYS.dailyCheckIns, nextHistory))) return;
      const completionText = copy.checkInSaved;
      setDailyCheckInHistory(nextHistory);
      setDailyCheckIn({
        ...session,
        active: false,
        pending: null,
        completed: true,
        messages: [
          ...session.messages,
          { role: "assistant", text: completionText },
        ],
      });
      speak(completionText, language);
    } finally {
      setDailyCheckInSaving(false);
    }
  }

  function advanceDailyCheckIn(session) {
    const nextStep = session.step + 1;
    if (nextStep >= 4) {
      return finishDailyCheckIn(session);
    }

    const prompt = getDailyCheckInPrompt(nextStep, language);
    const todayExpenses =
      nextStep === 1
        ? expenses.filter((expense) => expense.date === localDateString(new Date()))
        : [];
    const todayTotal = todayExpenses.reduce(
      (sum, expense) => sum + Number(expense.amount),
      0
    );
    const question =
      todayExpenses.length > 0
        ? isHindi
          ? `आज ${formatCurrency(todayTotal)} के ${todayExpenses.length} खर्च पहले से दर्ज हैं। दोबारा न बताएँ। ${prompt.question}`
          : `${todayExpenses.length} expenses totaling ${formatCurrency(todayTotal)} are already logged today. Only include new ones. ${prompt.question}`
        : prompt.question;
    const nextSession = {
      ...session,
      step: nextStep,
      pending: null,
      messages: [
        ...session.messages,
        { role: "assistant", text: question },
      ],
    };
    setDailyCheckIn(nextSession);
    speak(question, language);
  }

  async function submitDailyCheckInAnswer() {
    const answer = dailyCheckInInput.trim();
    if (!dailyCheckIn?.active || !answer || dailyCheckInSaving) return;

    const prompt = getDailyCheckInPrompt(dailyCheckIn.step, language);
    const answers = { ...dailyCheckIn.answers, [prompt.answerKey]: answer };
    const answeredSession = {
      ...dailyCheckIn,
      answers,
      messages: [
        ...dailyCheckIn.messages,
        { role: "user", text: answer },
      ],
    };
    setDailyCheckInInput("");
    setError("");

    if (dailyCheckIn.step === 1 && !isCheckInSkipAnswer(answer)) {
      const date = localDateString(new Date());
      const entries = parseExpenseTranscript(answer, new Date()).map(
        (expense, index) => ({
          ...expense,
          date,
          id: `check-in-expense-${Date.now()}-${index}`,
        })
      );
      if (entries.length) {
        const total = entries.reduce(
          (sum, expense) => sum + Number(expense.amount),
          0
        );
        const confirmation = copy.checkInPendingExpenses(
          entries.length,
          total
        );
        const session = {
          ...answeredSession,
          pending: { type: "expenses", entries },
          messages: [
            ...answeredSession.messages,
            { role: "assistant", text: confirmation },
          ],
        };
        setDailyCheckIn(session);
        speak(confirmation, language);
        return;
      }

      const session = {
        ...answeredSession,
        messages: [
          ...answeredSession.messages,
          { role: "assistant", text: copy.checkInNoAmount },
        ],
      };
      advanceDailyCheckIn(session);
      return;
    }

    if (dailyCheckIn.step === 3 && !isCheckInSkipAnswer(answer)) {
      const today = localDateString(new Date());
      const parsedPayments = parsePaymentTranscript(answer, new Date());
      const entries = parsedPayments
        .filter((payment) => payment.dueDay !== null || payment.dueDate !== today)
        .map((payment, index) => ({
          ...payment,
          id: `check-in-payment-${Date.now()}-${index}`,
          dueDay: payment.recurring
            ? Number(payment.dueDate.slice(-2))
            : payment.dueDay,
        }));

      if (entries.length) {
        const confirmation = copy.checkInPendingBills(entries.length);
        setDailyCheckIn({
          ...answeredSession,
          pending: { type: "payments", entries },
          messages: [
            ...answeredSession.messages,
            { role: "assistant", text: confirmation },
          ],
        });
        speak(confirmation, language);
        return;
      }

      const feedback = parsedPayments.length
        ? copy.checkInBillDate
        : copy.checkInNoBill;
      advanceDailyCheckIn({
        ...answeredSession,
        messages: [
          ...answeredSession.messages,
          { role: "assistant", text: feedback },
        ],
      });
      return;
    }

    advanceDailyCheckIn(answeredSession);
  }

  async function resolveDailyCheckInEntries(saveEntries) {
    const session = dailyCheckIn;
    const pending = session?.pending;
    if (!session?.active || !pending || dailyCheckInSaving) return;

    setDailyCheckInSaving(true);
    try {
      if (saveEntries && pending.type === "expenses") {
        const nextExpenses = [...pending.entries, ...expenses];
        if (!(await saveValue(STORAGE_KEYS.expenses, nextExpenses))) return;
        setExpenses(nextExpenses);
      } else if (saveEntries && pending.type === "payments") {
        const nextPayments = [...pending.entries, ...payments];
        if (!(await saveValue(STORAGE_KEYS.payments, nextPayments))) return;
        setPayments(nextPayments);
      }

      const confirmation = saveEntries
        ? pending.type === "expenses"
          ? isHindi
            ? "आज के खर्च सेव कर दिए।"
            : "Today's expenses are saved."
          : copy.checkInBillSaved
        : isHindi
          ? "ठीक है, अभी कुछ सेव नहीं किया।"
          : "Okay, I didn't save anything.";
      await advanceDailyCheckIn({
        ...session,
        pending: null,
        messages: [
          ...session.messages,
          { role: "assistant", text: confirmation },
        ],
      });
    } finally {
      setDailyCheckInSaving(false);
    }
  }

  async function exportCsv() {
    try {
      const csv = buildCsv(expenses, payments);
      if (Platform.OS === "web") {
        await Share.share({ message: csv, title: "Rupee expenses" });
        return;
      }
      const fileUri = `${FileSystem.cacheDirectory}rupee-expenses.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csv, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: "text/csv" });
      } else {
        throw new Error("File sharing is not available on this device.");
      }
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? `Couldn't export CSV: ${exportError.message}`
          : "Couldn't export CSV."
      );
    }
  }

  const today = localDateString(new Date());
  const currentMonth = today.slice(0, 7);
  const dashboard = getMonthlyDashboardData(expenses, currentMonth);
  const categoryWarnings = getCategoryBudgetWarnings(
    categoryBudgets,
    dashboard.categoryTotals
  ).filter((warning) => PRIMARY_BUDGET_CATEGORIES.includes(warning.category));
  const topCategories = CATEGORY_NAMES
    .map((category) => ({
      category,
      amount: dashboard.categoryTotals[category] ?? 0,
    }))
    .filter((entry) => entry.amount > 0)
    .sort((left, right) => right.amount - left.amount)
    .slice(0, 4);
  if (!topCategories.length) {
    topCategories.push(
      ...PRIMARY_BUDGET_CATEGORIES.map((category) => ({
        category,
        amount: 0,
      }))
    );
  }
  const leaks = findSpendingLeaks(expenses, currentMonth);
  const dueReminders = getDueReminders(payments, new Date(), language);
  const period = getPeriodRange(expenseView, periodAnchor);
  const periodExpenses = expenses
    .filter((item) => item.date >= period.start && item.date <= period.end)
    .sort((left, right) => right.date.localeCompare(left.date));
  const periodTotal = periodExpenses.reduce(
    (sum, item) => sum + Number(item.amount),
    0
  );
  const orderedPayments = [...payments].sort((a, b) =>
    getNextDueDate(a).localeCompare(getNextDueDate(b))
  );
  const nextSevenDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = localDateString(date);
    const amount = expenses
      .filter((item) => item.date === key)
      .reduce((sum, item) => sum + Number(item.amount), 0);
    return { day: key.slice(-2), amount };
  });
  const maxDaily = Math.max(...nextSevenDays.map((day) => day.amount), 1);
  const monthlyBudgetValue = Number(monthlyBudget) || 0;
  const monthlyBudgetRatio = monthlyBudgetValue
    ? Math.min(100, (dashboard.total / monthlyBudgetValue) * 100)
    : 0;

  function changePeriod(direction) {
    const anchor = dateFromString(periodAnchor);
    if (expenseView === "day") {
      anchor.setDate(anchor.getDate() + direction);
    } else if (expenseView === "week") {
      anchor.setDate(anchor.getDate() + direction * 7);
    } else {
      anchor.setMonth(anchor.getMonth() + direction);
    }
    setPeriodAnchor(localDateString(anchor));
  }

  function renderHeader() {
    return (
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandMark}>
            <Ionicons name="wallet-outline" size={21} color="#fff" />
          </View>
          <View>
            <Text style={styles.brandName}>rupee</Text>
            <Text style={styles.tagline}>{copy.tagline}</Text>
          </View>
        </View>
        <View style={styles.languageToggle}>
          {[
            ["hi-IN", "हिन्दी"],
            ["en-IN", "EN"],
          ].map(([value, label]) => (
            <Pressable
              key={value}
              onPress={() => setLanguage(value)}
              style={[
                styles.languageOption,
                language === value && styles.languageOptionActive,
              ]}
            >
              <Text
                style={[
                  styles.languageOptionText,
                  language === value && styles.languageOptionTextActive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  function renderVoiceEntry() {
    const isRecording = recorderState.isRecording;
    return (
      <Card style={styles.voiceCard}>
        <Text style={styles.eyebrow}>{copy.speakExpense}</Text>
        <View style={styles.micWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isRecording ? copy.stop : copy.record}
            onPress={isRecording ? stopRecording : startRecording}
            disabled={busy}
            style={[
              styles.micButton,
              isRecording && styles.micButtonActive,
              busy && styles.buttonDisabled,
            ]}
          >
            <Ionicons
              name={isRecording ? "stop" : "mic-outline"}
              size={24}
              color="#fff"
            />
          </Pressable>
          <Text style={styles.hint}>
            {busy
              ? copy.transcribing
              : isRecording
                ? copy.stop
                : isHindi
                  ? "हिंदी या Hinglish में बोलें"
                  : "Speak in English, Hindi, or Hinglish"}
          </Text>
        </View>
        <Text style={styles.privacyNote}>{copy.privacy}</Text>
        {transcript ? (
          <View style={styles.transcriptBox}>
            <TextLabel>{copy.transcript}</TextLabel>
            <Text style={styles.transcriptText}>{transcript}</Text>
            <Button secondary onPress={() => reviewTranscript()}>
              {copy.review}
            </Button>
          </View>
        ) : null}
        <View style={styles.divider} />
        <TextLabel>{copy.manual}</TextLabel>
        <Field
          value={manualText}
          onChangeText={setManualText}
          placeholder={copy.textPlaceholder}
          multiline
        />
        <Button
          secondary
          onPress={addManualEntry}
          disabled={!manualText.trim()}
        >
          {copy.addText}
        </Button>
      </Card>
    );
  }

  function renderExpenseReview() {
    if (!expenseDrafts.length) return null;
    return (
      <Card>
        <Text style={styles.cardTitle}>{copy.review}</Text>
        {expenseDrafts.map((draft) => (
          <View key={draft.id} style={styles.draftCard}>
            <Field
              label={copy.item}
              value={draft.item}
              onChangeText={(item) =>
                setExpenseDrafts((current) =>
                  current.map((entry) =>
                    entry.id === draft.id ? { ...entry, item } : entry
                  )
                )
              }
            />
            <Field
              label={copy.amount}
              value={String(draft.amount)}
              keyboardType="decimal-pad"
              onChangeText={(amount) =>
                setExpenseDrafts((current) =>
                  current.map((entry) =>
                    entry.id === draft.id ? { ...entry, amount } : entry
                  )
                )
              }
            />
            <Field
              label={copy.dueDate}
              value={draft.date}
              placeholder="YYYY-MM-DD"
              onChangeText={(date) =>
                setExpenseDrafts((current) =>
                  current.map((entry) =>
                    entry.id === draft.id ? { ...entry, date } : entry
                  )
                )
              }
            />
            <TextLabel>{isHindi ? "श्रेणी" : "Category"}</TextLabel>
            <View style={styles.chipRow}>
              {CATEGORY_NAMES.map((category) => (
                <Pressable
                  key={category}
                  onPress={() =>
                    setExpenseDrafts((current) =>
                      current.map((entry) =>
                        entry.id === draft.id ? { ...entry, category } : entry
                      )
                    )
                  }
                  style={[
                    styles.chip,
                    draft.category === category && styles.chipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.category === category && styles.chipTextActive,
                    ]}
                  >
                    {category}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Button
              danger
              secondary
              onPress={() =>
                setExpenseDrafts((current) =>
                  current.filter((entry) => entry.id !== draft.id)
                )
              }
            >
              {copy.delete}
            </Button>
          </View>
        ))}
        <Button onPress={saveExpenseDrafts}>{copy.saveExpenses}</Button>
      </Card>
    );
  }

  function renderPaymentReview() {
    if (!paymentDrafts.length) return null;
    return (
      <Card>
        <Text style={styles.cardTitle}>{copy.review}</Text>
        {paymentDrafts.map((draft) => (
          <View key={draft.id} style={styles.draftCard}>
            <Field
              label={copy.paymentName}
              value={draft.name}
              onChangeText={(name) =>
                setPaymentDrafts((current) =>
                  current.map((entry) =>
                    entry.id === draft.id ? { ...entry, name } : entry
                  )
                )
              }
            />
            <Field
              label={copy.amount}
              value={String(draft.amount)}
              keyboardType="decimal-pad"
              onChangeText={(amount) =>
                setPaymentDrafts((current) =>
                  current.map((entry) =>
                    entry.id === draft.id ? { ...entry, amount } : entry
                  )
                )
              }
            />
            <Field
              label={copy.dueDate}
              value={draft.dueDate}
              placeholder="YYYY-MM-DD"
              onChangeText={(dueDate) =>
                setPaymentDrafts((current) =>
                  current.map((entry) =>
                    entry.id === draft.id ? { ...entry, dueDate } : entry
                  )
                )
              }
            />
            <View style={styles.switchRow}>
              <TextLabel>{copy.recurring}</TextLabel>
              <Switch
                value={Boolean(draft.recurring)}
                trackColor={{ true: COLORS.green }}
                onValueChange={(recurring) =>
                  setPaymentDrafts((current) =>
                    current.map((entry) =>
                      entry.id === draft.id ? { ...entry, recurring } : entry
                    )
                  )
                }
              />
            </View>
            <Button
              danger
              secondary
              onPress={() =>
                setPaymentDrafts((current) =>
                  current.filter((entry) => entry.id !== draft.id)
                )
              }
            >
              {copy.delete}
            </Button>
          </View>
        ))}
        <Button onPress={savePaymentDrafts}>{copy.savePayments}</Button>
      </Card>
    );
  }

  function renderDashboard() {
    const insight = categoryWarnings[0]
      ? {
          title: isHindi ? "बजट अलर्ट" : "Budget alert",
          text: `${categoryWarnings[0].category}: ${categoryWarnings[0].percent}%`,
          color: COLORS.amber,
        }
      : leaks[0]
        ? {
            title: isHindi ? "बार-बार का खर्च" : "Repeat spend",
            text: `${leaks[0].name} · ${leaks[0].count}× · ${formatCurrency(leaks[0].total)}`,
            color: COLORS.green,
          }
        : dueReminders.find((reminder) => reminder.kind === "payment")
          ? {
              title: isHindi ? "भुगतान जल्द देय" : "Payment coming up",
              text: dueReminders.find((reminder) => reminder.kind === "payment")
                .body,
              color: COLORS.amber,
            }
          : {
              title: isHindi ? "सब ठीक है" : "Looking good",
              text: isHindi
                ? "कोई जरूरी अलर्ट नहीं है।"
                : "No budget or payment alerts right now.",
              color: COLORS.green,
            };

    return (
      <>
        <View
          style={[
            styles.dashboardHeading,
            compactDashboard && styles.dashboardHeadingCompact,
          ]}
        >
          <Text style={styles.eyebrow}>{copy.greeting}</Text>
          <Text style={styles.dashboardMonth}>
            {new Intl.DateTimeFormat(language, {
              month: "long",
              year: "numeric",
            }).format(new Date())}
          </Text>
        </View>
        <Card
          style={[
            styles.dashboardBudgetCard,
            compactDashboard && styles.dashboardBudgetCardCompact,
          ]}
        >
          <View style={styles.dashboardBudgetTop}>
            <Text style={styles.dashboardSectionTitle}>{copy.budget}</Text>
            <View style={styles.inlineField}>
              <TextInput
                accessibilityLabel={copy.budget}
                value={monthlyBudgetInput}
                onChangeText={setMonthlyBudgetInput}
                keyboardType="decimal-pad"
                placeholder="₹ monthly"
                style={[styles.input, styles.dashboardBudgetInput]}
              />
              <Button onPress={saveMonthlyBudget}>
                {isHindi ? "सेव" : "Save"}
              </Button>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setCategoryBudgetModalVisible(true)}
            style={styles.dashboardCategorySetup}
          >
            <Text style={styles.dashboardCategorySetupText}>
              {copy.categoryBudget}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={COLORS.green}
            />
          </Pressable>
        </Card>
        <Card
          style={[
            styles.dashboardSpendCard,
            compactDashboard && styles.dashboardSpendCardCompact,
          ]}
        >
          <View style={styles.dashboardSpendHeader}>
            <View>
              <Text style={styles.totalLabel}>{copy.monthSpend}</Text>
              <Text
                style={[
                  styles.totalAmount,
                  compactDashboard && styles.dashboardTotalAmountCompact,
                ]}
              >
                {formatCurrency(dashboard.total)}
              </Text>
            </View>
            {monthlyBudgetValue > 0 && (
              <View style={styles.dashboardRemaining}>
                <Text style={styles.dashboardRemainingLabel}>
                  {dashboard.total > monthlyBudgetValue
                    ? isHindi
                      ? "बजट से अधिक"
                      : "Over budget"
                    : isHindi
                      ? "बाकी"
                      : "Left"}
                </Text>
                <Text style={styles.dashboardRemainingAmount}>
                  {formatCurrency(
                    Math.abs(monthlyBudgetValue - dashboard.total)
                  )}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.dashboardProgressTrack}>
            <View
              style={[
                styles.dashboardProgressFill,
                {
                  width: `${monthlyBudgetValue ? monthlyBudgetRatio : 0}%`,
                  backgroundColor:
                    monthlyBudgetValue && dashboard.total >= monthlyBudgetValue
                      ? "#f2c477"
                      : "#b9e3c5",
                },
              ]}
            />
          </View>
          <Text style={styles.dashboardSpendCaption}>
            {monthlyBudgetValue
              ? `${Math.round((dashboard.total / monthlyBudgetValue) * 100)}% ${isHindi ? "मासिक बजट इस्तेमाल" : "of monthly budget used"}`
              : isHindi
                ? "ऊपर मासिक बजट जोड़ें"
                : "Set a monthly budget above to track progress"}
          </Text>
        </Card>
        <View
        style={[
          styles.dashboardAnalyticsGrid,
          compactDashboard && styles.dashboardAnalyticsGridCompact,
        ]}
        >
          <Card style={styles.dashboardAnalyticCard}>
            <Text style={styles.dashboardSectionTitle}>{copy.category}</Text>
            {topCategories.map(({ category, amount }) => {
              const percent = dashboard.total
                ? Math.round((amount / dashboard.total) * 100)
                : 0;
              return (
                <View key={category} style={styles.dashboardCategoryRow}>
                  <View style={styles.dashboardCategoryHeading}>
                    <View
                      style={[
                        styles.categoryDot,
                        { backgroundColor: CATEGORY_COLORS[category] },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={styles.dashboardCategoryName}
                    >
                      {category}
                    </Text>
                  </View>
                  <Text style={styles.dashboardCategoryAmount}>
                    {formatCurrency(amount)}
                  </Text>
                  <View style={styles.dashboardMiniTrack}>
                    <View
                      style={[
                        styles.dashboardMiniFill,
                        {
                          width: `${percent}%`,
                          backgroundColor: CATEGORY_COLORS[category],
                        },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </Card>
          <Card style={styles.dashboardAnalyticCard}>
            <Text style={styles.dashboardSectionTitle}>{copy.daily}</Text>
            <View style={styles.dashboardChart}>
              {nextSevenDays.map((item, index) => (
                <View style={styles.chartItem} key={`${item.day}-${index}`}>
                  <View
                    style={[
                      styles.dashboardBar,
                      {
                        height: Math.max(5, (item.amount / maxDaily) * 72),
                        opacity: item.amount ? 1 : 0.3,
                      },
                    ]}
                  />
                  <Text style={styles.chartLabel}>{item.day}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.dashboardWeekTotal}>
              {formatCurrency(
                nextSevenDays.reduce((sum, item) => sum + item.amount, 0)
              )}{" "}
              <Text style={styles.dashboardWeekCaption}>
                {isHindi ? "पिछले 7 दिन" : "last 7 days"}
              </Text>
            </Text>
          </Card>
        </View>
        <View
          style={[
            styles.dashboardInsight,
            compactDashboard && styles.dashboardInsightCompact,
          ]}
        >
          <View
            style={[
              styles.dashboardInsightDot,
              { backgroundColor: insight.color },
            ]}
          />
          <View style={styles.flexInput}>
            <Text style={styles.dashboardInsightTitle}>{insight.title}</Text>
            <Text numberOfLines={1} style={styles.dashboardInsightText}>
              {insight.text}
            </Text>
            {categoryWarnings[0] && leaks[0] && (
              <Text numberOfLines={1} style={styles.dashboardInsightMeta}>
                {isHindi ? "बार-बार:" : "Repeats:"} {leaks[0].name} ·{" "}
                {leaks[0].count}× · {formatCurrency(leaks[0].total)}
              </Text>
            )}
          </View>
        </View>
      </>
    );
  }

  function renderExpenses() {
    return (
      <>
        <View style={styles.pageHeading}>
          <Text style={styles.eyebrow}>{copy.expenses}</Text>
          <Text style={styles.pageTitle}>{copy.total}</Text>
        </View>
        {renderVoiceEntry()}
        {renderExpenseReview()}
        <Card>
          <View style={styles.segmentRow}>
            {[
              ["day", copy.today],
              ["week", copy.week],
              ["month", copy.month],
            ].map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setExpenseView(value)}
                style={[
                  styles.segment,
                  expenseView === value && styles.segmentActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    expenseView === value && styles.segmentTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.periodNav}>
            <Pressable onPress={() => changePeriod(-1)} style={styles.periodButton}>
              <Ionicons name="chevron-back" size={19} color={COLORS.green} />
            </Pressable>
            <Text style={styles.bodyText}>
              {formatDate(period.start, language)} – {formatDate(period.end, language)}
            </Text>
            <Pressable onPress={() => changePeriod(1)} style={styles.periodButton}>
              <Ionicons name="chevron-forward" size={19} color={COLORS.green} />
            </Pressable>
          </View>
          <View style={styles.summaryRow}>
            <View>
              <Text style={styles.hint}>{copy.total}</Text>
              <Text style={styles.cardTitle}>{formatCurrency(periodTotal)}</Text>
            </View>
            <Text style={styles.hint}>{periodExpenses.length} {copy.expenses}</Text>
          </View>
          {periodExpenses.length ? (
            periodExpenses.map((item) => (
              <View key={item.id} style={styles.listRow}>
                <View style={styles.recordIcon}>
                  <Ionicons
                    name={getCategoryIcon(item.category)}
                    size={17}
                    color={COLORS.green}
                  />
                </View>
                <View style={styles.flexInput}>
                  <Text style={styles.recordName}>{item.item}</Text>
                  <Text style={styles.hint}>
                    {item.category} · {formatDate(item.date, language)}
                  </Text>
                </View>
                <Text style={styles.recordAmount}>
                  {formatCurrency(item.amount)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${copy.delete} ${item.item}`}
                  onPress={() =>
                    Alert.alert(
                      copy.delete,
                      item.item,
                      [
                        { text: isHindi ? "रद्द करें" : "Cancel", style: "cancel" },
                        {
                          text: copy.delete,
                          style: "destructive",
                          onPress: () => deleteExpense(item.id),
                        },
                      ]
                    )
                  }
                >
                  <Ionicons name="close-outline" size={21} color={COLORS.red} />
                </Pressable>
              </View>
            ))
          ) : (
            <Text style={styles.hint}>{copy.noExpenses}</Text>
          )}
          <Button secondary onPress={exportCsv}>
            {copy.export}
          </Button>
        </Card>
      </>
    );
  }

  function renderPayments() {
    return (
      <>
        <View style={styles.pageHeading}>
          <Text style={styles.eyebrow}>{copy.dueSoon}</Text>
          <Text style={styles.pageTitle}>{copy.payments}</Text>
        </View>
        {renderVoiceEntry()}
        {renderPaymentReview()}
        <Card>
          <View style={styles.sectionHeading}>
            <Text style={styles.cardTitle}>{copy.payments}</Text>
            <Button secondary onPress={exportCsv}>
              {copy.export}
            </Button>
          </View>
          {dueReminders.map((reminder) => (
            <View key={reminder.id} style={styles.reminderCard}>
              <Text style={styles.recordName}>{reminder.title}</Text>
              <Text style={styles.bodyText}>{reminder.body}</Text>
              <Button
                secondary
                onPress={() => speak(reminder.speech, language)}
              >
                {copy.listen}
              </Button>
            </View>
          ))}
          {orderedPayments.length ? (
            orderedPayments.map((payment) => (
              <View style={styles.listRow} key={payment.id}>
                <View style={styles.recordIcon}>
                  <Ionicons
                    name="card-outline"
                    size={17}
                    color={COLORS.green}
                  />
                </View>
                <View style={styles.flexInput}>
                  <Text style={styles.recordName}>{payment.name}</Text>
                  <Text style={styles.hint}>
                    {payment.recurring ? copy.repeat : payment.type} · {copy.due}{" "}
                    {formatDate(getNextDueDate(payment), language)}
                  </Text>
                </View>
                <Text style={styles.recordAmount}>
                  {formatCurrency(payment.amount)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${copy.delete} ${payment.name}`}
                  onPress={() =>
                    Alert.alert(
                      copy.delete,
                      payment.name,
                      [
                        { text: isHindi ? "रद्द करें" : "Cancel", style: "cancel" },
                        {
                          text: copy.delete,
                          style: "destructive",
                          onPress: () => deletePayment(payment.id),
                        },
                      ]
                    )
                  }
                >
                  <Ionicons name="close-outline" size={21} color={COLORS.red} />
                </Pressable>
              </View>
            ))
          ) : (
            <Text style={styles.hint}>{copy.noPayments}</Text>
          )}
        </Card>
        <Card>
          <Text style={styles.cardTitle}>
            {notificationEnabled ? copy.alertsOn : copy.alerts}
          </Text>
          <Text style={styles.hint}>
            {isHindi
              ? "फोन के समय के अनुसार सुबह 9 बजे, देय तारीख से 3 दिन पहले, 1 दिन पहले और उस दिन सूचना।"
              : "Reminders run at 9 AM in the phone's time zone: three days before, one day before, and on the due date."}
          </Text>
          {notificationEnabled && (
            <Text style={styles.hint}>
              {remotePushStatus === "ready"
                ? copy.remoteActive
                : remotePushStatus === "syncing"
                  ? copy.remoteSyncing
                  : remotePushStatus === "needsBuild"
                    ? copy.remoteNeedsBuild
                    : remotePushStatus === "needsProject"
                      ? copy.remoteNeedsProject
                      : remotePushStatus === "unsupported"
                        ? copy.remoteUnsupported
                        : remotePushStatus === "error"
                          ? copy.remoteError
                          : copy.remoteSyncing}
            </Text>
          )}
          {notificationEnabled ? (
            <Button secondary onPress={() => speakReminders()}>
              {copy.listen}
            </Button>
          ) : (
            <Button onPress={enableNotifications}>{copy.permission}</Button>
          )}
          {isHindi &&
            voiceList.length > 0 &&
            !voiceList.some((voice) =>
              voice.language?.toLowerCase().startsWith("hi")
            ) && <Text style={styles.warningText}>{copy.noHindiVoice}</Text>}
        </Card>
      </>
    );
  }

  function speakReminders() {
    if (dueReminders.length) {
      speak(dueReminders.map((reminder) => reminder.speech).join(" "), language);
    } else {
      setMessage(isHindi ? "अभी कोई भुगतान देय नहीं है।" : "No payments are due soon.");
    }
  }

  function renderCoach() {
    return (
      <>
        <View style={styles.pageHeading}>
          <Text style={styles.eyebrow}>{copy.coach}</Text>
          <Text style={styles.pageTitle}>{copy.ask}</Text>
          <Text style={styles.hint}>{copy.answer}</Text>
        </View>
        <Card>
          {coachMessages.length === 0 ? (
            <View style={styles.coachWelcome}>
              <Ionicons
                name="sparkles-outline"
                size={42}
                color={COLORS.green}
              />
              <Text style={styles.recordName}>{copy.coach}</Text>
              <Text style={styles.hint}>
                {isHindi
                  ? "अपने खर्च और आने वाले भुगतान के बारे में पूछें।"
                  : "Ask about your spending and upcoming payments."}
              </Text>
            </View>
          ) : (
            coachMessages.map((entry, index) => (
              <View
                key={`${entry.role}-${index}`}
                style={[
                  styles.chatBubble,
                  entry.role === "assistant" && styles.chatBubbleAssistant,
                ]}
              >
                <Text style={styles.hint}>
                  {entry.role === "assistant" ? "Rupee" : isHindi ? "आप" : "You"}
                </Text>
                <Text style={styles.bodyText}>{entry.text}</Text>
                {entry.role === "assistant" && (
                  <Pressable
                    onPress={() =>
                      speak(entry.text, entry.language ?? language)
                    }
                  >
                    <Text style={styles.textLink}>{copy.listen}</Text>
                  </Pressable>
                )}
              </View>
            ))
          )}
          {coachVoiceActive ? (
            <View style={styles.voiceModePanel}>
              <Animated.View
                style={[
                  styles.voiceOrb,
                  coachVoicePhase === "listening" && styles.voiceOrbListening,
                  coachVoicePhase === "speaking" && styles.voiceOrbSpeaking,
                  (coachVoicePhase === "listening" ||
                    coachVoicePhase === "speaking") && {
                    transform: [{ scale: coachGlowScale }],
                  },
                ]}
              >
                <Ionicons
                  name={
                    coachVoicePhase === "listening"
                      ? "mic"
                      : coachVoicePhase === "speaking"
                        ? "volume-high"
                        : coachVoicePhase === "thinking"
                          ? "sparkles"
                          : "mic-outline"
                  }
                  size={28}
                  color="#fff"
                />
              </Animated.View>
              <Text style={styles.recordName}>
                {coachVoicePhase === "listening"
                  ? isHindi
                    ? "सुन रहा हूँ... बोलें (रुकने पर अपने-आप भेजेगा)"
                    : "Listening... Speak now (auto-sends on pause)"
                  : coachVoicePhase === "thinking"
                    ? isHindi
                      ? "सोच रहा हूँ..."
                      : "Thinking..."
                    : coachVoicePhase === "speaking"
                      ? isHindi
                        ? "बोल रहा हूँ..."
                        : "Speaking..."
                      : isHindi
                        ? "बोलने के लिए टैप करें"
                        : "Tap to speak"}
              </Text>
              <View style={styles.voiceModeActions}>
                {coachVoicePhase === "listening" && (
                  <Button onPress={stopRecording}>
                    {isHindi ? "भेजें" : "Done speaking"}
                  </Button>
                )}
                {coachVoicePhase === "speaking" && (
                  <Button onPress={interruptCoachAndListen}>
                    {isHindi ? "रोकें और बोलें" : "Interrupt & speak"}
                  </Button>
                )}
                {coachVoicePhase === "idle" && !busy && (
                  <Button onPress={() => startRecording("coach")}>
                    {isHindi ? "फिर बोलें" : "Speak"}
                  </Button>
                )}
                <Button secondary onPress={stopCoachVoiceSession}>
                  {isHindi ? "वॉइस बंद करें" : "End voice"}
                </Button>
              </View>
            </View>
          ) : (
            <Button
              secondary
              onPress={startCoachVoiceSession}
              disabled={busy}
            >
              {isHindi ? "वॉइस चैट शुरू करें" : "Ask by voice"}
            </Button>
          )}
          <Field
            value={coachQuestion}
            onChangeText={setCoachQuestion}
            placeholder={copy.askPlaceholder}
            multiline
          />
          <Button onPress={askCoach} disabled={busy || !coachQuestion.trim()}>
            {busy ? <ActivityIndicator color="#fff" /> : copy.send}
          </Button>
        </Card>
      </>
    );
  }

  function renderDailyCheckIn() {
    const activePrompt = dailyCheckIn?.active
      ? getDailyCheckInPrompt(dailyCheckIn.step, language)
      : null;

    return (
      <>
        <View style={styles.pageHeading}>
          <Text style={styles.eyebrow}>{copy.rupeeVoice}</Text>
          <Text style={styles.pageTitle}>
            {isHindi ? "आपका रोज़ का चेक-इन" : "Your daily check-in"}
          </Text>
          <Text style={styles.hint}>{copy.rupeeVoiceIntro}</Text>
        </View>
        <Card>
          {dailyCheckIn?.messages.map((entry, index) => (
            <View
              key={`${entry.role}-${index}`}
              style={[
                styles.chatBubble,
                entry.role === "assistant" && styles.chatBubbleAssistant,
              ]}
            >
              <Text style={styles.hint}>
                {entry.role === "assistant"
                  ? copy.rupeeVoice
                  : isHindi
                    ? "आप"
                    : "You"}
              </Text>
              <Text style={styles.bodyText}>{entry.text}</Text>
              {entry.role === "assistant" && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copy.listen}
                  onPress={() => speak(entry.text, language)}
                >
                  <Text style={styles.textLink}>{copy.listen}</Text>
                </Pressable>
              )}
            </View>
          ))}
          {dailyCheckIn?.active && dailyCheckIn.pending ? (
            <View style={styles.checkInPending}>
              {dailyCheckIn.pending.entries.map((entry, index) => (
                <View
                  key={`${dailyCheckIn.pending.type}-${entry.id}`}
                  style={styles.checkInPendingRow}
                >
                  <Text style={styles.bodyText}>
                    {dailyCheckIn.pending.type === "expenses"
                      ? entry.item
                      : entry.name}
                  </Text>
                  <Text style={styles.recordAmount}>
                    {formatCurrency(entry.amount)}
                  </Text>
                  <Text style={styles.hint}>
                    {formatDate(
                      dailyCheckIn.pending.type === "expenses"
                        ? entry.date
                        : entry.dueDate,
                      language
                    )}
                  </Text>
                </View>
              ))}
              <View style={styles.checkInActions}>
                <Button
                  style={styles.checkInAction}
                  onPress={() => resolveDailyCheckInEntries(true)}
                  disabled={dailyCheckInSaving}
                >
                  {dailyCheckIn.pending.type === "expenses"
                    ? copy.saveCheckInExpenses
                    : copy.saveCheckInBill}
                </Button>
                <Button
                  secondary
                  style={styles.checkInAction}
                  onPress={() => resolveDailyCheckInEntries(false)}
                  disabled={dailyCheckInSaving}
                >
                  {copy.skipCheckInEntries}
                </Button>
              </View>
            </View>
          ) : dailyCheckIn?.active ? (
            <>
              <Field
                label={
                  activePrompt?.answerKey === "spending"
                    ? copy.expenses
                    : activePrompt?.answerKey === "bills"
                      ? copy.payments
                      : copy.rupeeVoice
                }
                value={dailyCheckInInput}
                onChangeText={setDailyCheckInInput}
                placeholder={
                  activePrompt?.placeholder ?? copy.dailyCheckInPlaceholder
                }
                multiline
              />
              <Button
                onPress={submitDailyCheckInAnswer}
                disabled={!dailyCheckInInput.trim() || dailyCheckInSaving}
              >
                {copy.sendCheckInAnswer}
              </Button>
            </>
          ) : (
            <Button onPress={startDailyCheckIn}>
              {dailyCheckIn?.completed
                ? copy.startAnotherCheckIn
                : copy.activateRupeeVoice}
            </Button>
          )}
        </Card>
        <Card>
          <Text style={styles.cardTitle}>{copy.checkInHistory}</Text>
          {dailyCheckInHistory.length ? (
            dailyCheckInHistory.slice(0, 5).map((entry) => (
              <View key={entry.date} style={styles.checkInHistoryEntry}>
                <Text style={styles.recordName}>
                  {formatDate(entry.date, language, { weekday: "short" })}
                </Text>
                {entry.answers?.day ? (
                  <Text style={styles.bodyText}>
                    {isHindi ? "दिन: " : "Day: "}
                    {entry.answers.day}
                  </Text>
                ) : null}
                {entry.answers?.monthPlans ? (
                  <Text style={styles.bodyText}>
                    {isHindi ? "महीने का प्लान: " : "Monthly plan: "}
                    {entry.answers.monthPlans}
                  </Text>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.hint}>{copy.checkInHistoryEmpty}</Text>
          )}
        </Card>
      </>
    );
  }

  function renderMe() {
    return (
      <>
        <View style={styles.pageHeading}>
          <Text style={styles.eyebrow}>{copy.demoAccount}</Text>
          <Text style={styles.pageTitle}>{copy.profile}</Text>
        </View>
        <Card style={styles.profileCard}>
          <View style={styles.profileAvatar}>
            <Text style={styles.profileAvatarText}>R</Text>
          </View>
          <Text style={styles.profileName}>{copy.demoUser}</Text>
          <Text style={styles.hint}>{copy.demoEmail}</Text>
          <View style={styles.profileBadge}>
            <Text style={styles.profileBadgeText}>{copy.demoAccount}</Text>
          </View>
        </Card>
        <Card style={styles.profileMenuCard}>
          <Text style={styles.cardTitle}>{copy.profile}</Text>
          <Text style={styles.hint}>{copy.accountNote}</Text>
          <Button
            secondary
            onPress={() => {
              setPage("coach");
              setError("");
              setMessage("");
            }}
          >
            {copy.openCoach}
          </Button>
          <Button secondary onPress={exportCsv}>
            {copy.export}
          </Button>
        </Card>
      </>
    );
  }

  function renderPage() {
    if (page === "expenses") return renderExpenses();
    if (page === "payments") return renderPayments();
    if (page === "coach") return renderCoach();
    if (page === "checkin") return renderDailyCheckIn();
    if (page === "me") return renderMe();
    return renderDashboard();
  }

  function openDailyCheckIn() {
    setPage("checkin");
    setError("");
    setMessage("");
  }

  function openCoach() {
    setPage("coach");
    setError("");
    setMessage("");
  }

  const coachGlowScale = breathingAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [0.99, 1.03],
  });
  const breathingOpacity = breathingAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [0.5, 0.85],
  });
  const splashWalletScale = breathingAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [0.98, 1.02],
  });
  const cashTranslateY = walletCashAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [20, -9],
  });
  const cashOpacity = walletCashAnimation.interpolate({
    inputRange: [0, 0.12, 0.28, 0.82, 0.96, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });

  if (!initialized) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.splashScreen}>
          <StatusBar style="dark" />
          <View style={styles.splashCenter}>
            <View style={styles.splashLogoStage}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.splashCashNote,
                  {
                    opacity: cashOpacity,
                    transform: [{ translateY: cashTranslateY }],
                  },
                ]}
              >
                <View style={styles.splashCashSeal}>
                  <Text style={styles.splashCashSymbol}>₹</Text>
                </View>
                <View style={styles.splashCashNoteLines}>
                  <View style={styles.splashCashNoteLine} />
                  <View
                    style={[
                      styles.splashCashNoteLine,
                      styles.splashCashNoteLineShort,
                    ]}
                  />
                </View>
              </Animated.View>
              <Animated.View
                style={[
                  styles.splashWallet,
                  { transform: [{ scale: splashWalletScale }] },
                ]}
              >
                <Svg width="128" height="90" viewBox="0 0 128 90">
                  <Path
                    d="M27 29h74a11 11 0 0 1 11 11v29a10 10 0 0 1-10 10H31A13 13 0 0 1 18 66V40a11 11 0 0 1 9-11Z"
                    fill={COLORS.green}
                  />
                  <Path
                    d="M26 39h78"
                    stroke="#8ac6a0"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <Path
                    d="M79 47h17a7 7 0 0 1 7 7v7a7 7 0 0 1-7 7H79"
                    fill={COLORS.greenDark}
                    stroke={COLORS.greenPale}
                    strokeWidth="2"
                  />
                  <Circle cx="94" cy="57.5" r="1.8" fill={COLORS.greenPale} />
                </Svg>
              </Animated.View>
            </View>
            <ActivityIndicator color={COLORS.green} />
            <Text style={styles.splashLoading}>{copy.loading}</Text>
          </View>
          <Text style={styles.splashBrand}>rupee</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        {renderHeader()}
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={12}
        >
          {page === "dashboard" ? (
            <View
              style={[
                styles.dashboardContent,
                compactDashboard && styles.dashboardContentCompact,
              ]}
            >
              {error ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>{error}</Text>
                  <Pressable onPress={() => setError("")}>
                    <Ionicons name="close-outline" size={20} color={COLORS.red} />
                  </Pressable>
                </View>
              ) : null}
              {message ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMessage("")}
                  style={styles.successBanner}
                >
                  <Text style={styles.successText}>{message}</Text>
                </Pressable>
              ) : null}
              {renderPage()}
            </View>
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.content}
            >
            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
                <Pressable onPress={() => setError("")}>
                  <Ionicons name="close-outline" size={20} color={COLORS.red} />
                </Pressable>
              </View>
            ) : null}
            {message ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setMessage("")}
                style={styles.successBanner}
              >
                <Text style={styles.successText}>{message}</Text>
              </Pressable>
            ) : null}
            {renderPage()}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
        <Modal
          visible={categoryBudgetModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setCategoryBudgetModalVisible(false)}
        >
          <View style={styles.categoryBudgetOverlay}>
            <Card style={styles.categoryBudgetDialog}>
              <Text style={styles.cardTitle}>{copy.categoryBudget}</Text>
              {PRIMARY_BUDGET_CATEGORIES.map((category) => (
                <View key={category} style={styles.budgetRow}>
                  <Text style={styles.bodyText}>{category}</Text>
                  <TextInput
                    accessibilityLabel={`${category} ${copy.budget}`}
                    value={budgetInputs[category] ?? ""}
                    onChangeText={(value) =>
                      setBudgetInputs((current) => ({
                        ...current,
                        [category]: value,
                      }))
                    }
                    keyboardType="decimal-pad"
                    placeholder="₹"
                    style={[styles.input, styles.budgetInput]}
                  />
                </View>
              ))}
              <View style={styles.categoryBudgetActions}>
                <Button
                  secondary
                  onPress={() => setCategoryBudgetModalVisible(false)}
                >
                  {copy.cancel}
                </Button>
                <Button onPress={saveCategoryBudgets}>
                  {copy.saveBudgets}
                </Button>
              </View>
            </Card>
          </View>
        </Modal>
        <View style={styles.tabBar}>
          {[NAV_ITEMS[0], NAV_ITEMS[1]].map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityLabel={isHindi ? item.hi : item.en}
              accessibilityState={{
                selected:
                  page === item.id || (item.id === "me" && page === "coach"),
              }}
              onPress={() => {
                setPage(item.id);
                setError("");
                setMessage("");
              }}
              style={styles.tab}
            >
              <Ionicons
                name={page === item.id ? item.activeIcon : item.icon}
                size={22}
                color={page === item.id ? COLORS.green : COLORS.muted}
              />
              <Text
                style={[
                  styles.tabText,
                  page === item.id && styles.navLabelActive,
                ]}
              >
                {isHindi ? item.hi : item.en}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.rupeeVoice}
            accessibilityState={{ selected: page === "checkin" }}
            onPress={openDailyCheckIn}
            style={styles.coachTab}
          >
            <View style={styles.coachButtonWrap}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.coachGlow,
                  {
                    opacity: breathingOpacity,
                    transform: [{ scale: coachGlowScale }],
                  },
                ]}
              >
                <Svg width="82" height="82" viewBox="0 0 82 82">
                  <Defs>
                    <RadialGradient
                      id="coach-glow-gradient"
                      cx="50%"
                      cy="50%"
                      r="50%"
                    >
                      <Stop
                        offset="58%"
                        stopColor={COLORS.green}
                        stopOpacity="0.32"
                      />
                      <Stop
                        offset="100%"
                        stopColor={COLORS.green}
                        stopOpacity="0"
                      />
                    </RadialGradient>
                  </Defs>
                  <Circle
                    cx="41"
                    cy="41"
                    r="41"
                    fill="url(#coach-glow-gradient)"
                  />
                </Svg>
              </Animated.View>
              <View style={styles.coachButton}>
                <Ionicons name="mic" size={24} color="#fff" />
              </View>
            </View>
            <Text
              style={[
                styles.coachTabLabel,
                page === "checkin" && styles.navLabelActive,
              ]}
            >
              {copy.rupeeVoiceAction}
            </Text>
          </Pressable>
          {[NAV_ITEMS[2], NAV_ITEMS[3]].map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityLabel={isHindi ? item.hi : item.en}
              accessibilityState={{
                selected:
                  page === item.id || (item.id === "me" && page === "coach"),
              }}
              onPress={() => {
                setPage(item.id);
                setError("");
                setMessage("");
              }}
              style={styles.tab}
            >
              <Ionicons
                name={page === item.id ? item.activeIcon : item.icon}
                size={22}
                color={
                  page === item.id || page === "coach"
                    ? COLORS.green
                    : COLORS.muted
                }
              />
              <Text
                style={[
                  styles.tabText,
                  (page === item.id || page === "coach") &&
                    styles.navLabelActive,
                ]}
              >
                {isHindi ? item.hi : item.en}
              </Text>
            </Pressable>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  splashScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingVertical: 28,
    backgroundColor: COLORS.background,
  },
  splashCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  splashLogoStage: {
    width: 128,
    height: 116,
    alignItems: "center",
    justifyContent: "center",
  },
  splashCashNote: {
    position: "absolute",
    top: 14,
    left: 33,
    width: 62,
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    borderWidth: 1,
    borderColor: "#9bc6a8",
    borderRadius: 7,
    backgroundColor: COLORS.greenPale,
  },
  splashCashSeal: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#9bc6a8",
    borderRadius: 12,
  },
  splashCashSymbol: {
    color: COLORS.greenDark,
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 22,
  },
  splashCashNoteLines: { gap: 4 },
  splashCashNoteLine: {
    width: 14,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#9bc6a8",
  },
  splashCashNoteLineShort: { width: 9 },
  splashWallet: {
    position: "absolute",
    bottom: 0,
    width: 128,
    height: 90,
    alignItems: "center",
    justifyContent: "center",
  },
  splashLoading: { color: COLORS.muted, fontSize: 14, fontWeight: "600" },
  splashBrand: { color: COLORS.ink, fontSize: 26, fontWeight: "800" },
  flex: { flex: 1 },
  dashboardContent: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 6,
    gap: 7,
  },
  dashboardContentCompact: { paddingTop: 2, paddingBottom: 3, gap: 5 },
  header: {
    minHeight: 68,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.background,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.green,
  },
  brandName: { color: COLORS.ink, fontSize: 18, fontWeight: "800" },
  tagline: { color: COLORS.muted, fontSize: 11 },
  languageToggle: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 12,
    backgroundColor: "#e9eee8",
  },
  languageOption: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9 },
  languageOptionActive: { backgroundColor: COLORS.green },
  languageOptionText: { color: COLORS.muted, fontSize: 12, fontWeight: "700" },
  languageOptionTextActive: { color: "#fff" },
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 22, gap: 13 },
  dashboardHeading: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 3,
  },
  dashboardHeadingCompact: { minHeight: 28 },
  dashboardMonth: { color: COLORS.ink, fontSize: 18, fontWeight: "800" },
  pageHeading: { gap: 4, paddingTop: 4, paddingBottom: 3 },
  eyebrow: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  pageTitle: { color: COLORS.ink, fontSize: 24, fontWeight: "800" },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
    gap: 12,
    shadowColor: "#334a38",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.045,
    shadowRadius: 12,
    elevation: 1,
  },
  dashboardBudgetCard: {
    padding: 10,
    borderRadius: 16,
    gap: 7,
  },
  dashboardBudgetCardCompact: { padding: 8, gap: 5 },
  dashboardBudgetTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dashboardSectionTitle: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  dashboardBudgetInput: {
    width: 108,
    minHeight: 38,
    paddingVertical: 7,
    paddingHorizontal: 9,
    fontSize: 14,
  },
  dashboardCategorySetup: {
    minHeight: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  dashboardCategorySetupText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "800",
  },
  dashboardSpendCard: {
    padding: 13,
    borderRadius: 18,
    borderColor: COLORS.greenDark,
    backgroundColor: COLORS.greenDark,
    gap: 6,
  },
  dashboardSpendCardCompact: { padding: 9, gap: 4 },
  dashboardTotalAmountCompact: { fontSize: 28, marginTop: 1 },
  dashboardSpendHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dashboardRemaining: { alignItems: "flex-end", gap: 2 },
  dashboardRemainingLabel: {
    color: "#d9eee0",
    fontSize: 12,
    fontWeight: "700",
  },
  dashboardRemainingAmount: { color: "#fff", fontSize: 16, fontWeight: "800" },
  dashboardProgressTrack: {
    height: 7,
    overflow: "hidden",
    borderRadius: 8,
    backgroundColor: "#476e59",
  },
  dashboardProgressFill: { height: "100%", borderRadius: 8 },
  dashboardSpendCaption: { color: "#d9eee0", fontSize: 12, fontWeight: "600" },
  dashboardAnalyticsGrid: {
    flex: 1,
    minHeight: 174,
    flexDirection: "row",
    alignItems: "stretch",
    gap: 8,
  },
  dashboardAnalyticsGridCompact: { minHeight: 122 },
  dashboardAnalyticCard: {
    flex: 1,
    minWidth: 0,
    padding: 10,
    borderRadius: 16,
    gap: 7,
  },
  dashboardCategoryRow: { gap: 3 },
  dashboardCategoryHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  dashboardCategoryName: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 11,
    fontWeight: "700",
  },
  dashboardCategoryAmount: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "600",
  },
  dashboardMiniTrack: {
    height: 3,
    overflow: "hidden",
    borderRadius: 5,
    backgroundColor: "#edf1eb",
  },
  dashboardMiniFill: { height: "100%", borderRadius: 5 },
  dashboardChart: {
    flex: 1,
    minHeight: 68,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    paddingTop: 5,
  },
  dashboardBar: {
    width: 12,
    minHeight: 5,
    borderRadius: 6,
    backgroundColor: COLORS.green,
  },
  dashboardWeekTotal: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  dashboardWeekCaption: { color: COLORS.muted, fontSize: 11, fontWeight: "500" },
  dashboardInsight: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
  },
  dashboardInsightCompact: { minHeight: 38, paddingVertical: 5 },
  dashboardInsightDot: { width: 8, height: 8, borderRadius: 4 },
  dashboardInsightTitle: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  dashboardInsightText: { color: COLORS.muted, fontSize: 11, lineHeight: 15 },
  dashboardInsightMeta: { color: COLORS.green, fontSize: 10, fontWeight: "700" },
  categoryBudgetOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    backgroundColor: "rgba(16, 29, 21, 0.45)",
  },
  categoryBudgetDialog: { width: "100%", maxWidth: 420 },
  categoryBudgetActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  totalCard: { backgroundColor: COLORS.greenDark, borderColor: COLORS.greenDark },
  totalLabel: { color: "#d9eee0", fontSize: 13, fontWeight: "600" },
  totalAmount: { color: "#fff", fontSize: 34, fontWeight: "800", marginTop: 4 },
  budgetTrack: {
    height: 7,
    marginTop: 8,
    overflow: "hidden",
    borderRadius: 10,
    backgroundColor: "#e8eee8",
  },
  budgetFill: {
    height: "100%",
    borderRadius: 10,
    backgroundColor: COLORS.green,
  },
  cardTitle: { color: COLORS.ink, fontSize: 16, fontWeight: "800" },
  label: { color: COLORS.muted, fontSize: 12, fontWeight: "700" },
  bodyText: { color: COLORS.ink, fontSize: 14, lineHeight: 21 },
  hint: { color: COLORS.muted, fontSize: 12, lineHeight: 19 },
  field: { gap: 6 },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: "#fbfcfa",
    color: COLORS.ink,
    fontSize: 14,
  },
  inputMultiline: { minHeight: 66, textAlignVertical: "top" },
  inlineField: { flexDirection: "row", alignItems: "center", gap: 8 },
  flexInput: { flex: 1, minWidth: 0 },
  button: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.green,
  },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  buttonSecondary: {
    borderWidth: 1,
    borderColor: "#dbe6dc",
    backgroundColor: "#f3f8f3",
  },
  buttonSecondaryText: { color: COLORS.greenDark },
  buttonDanger: { borderColor: "#f0d7d0", backgroundColor: "#fff5f2" },
  buttonDangerText: { color: COLORS.red },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
  voiceCard: { alignItems: "stretch" },
  micWrap: { alignItems: "center", paddingVertical: 8, gap: 9 },
  micButton: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 10,
    borderColor: "#e8f1e9",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.green,
  },
  micButtonActive: { backgroundColor: COLORS.red, borderColor: "#f8e8e4" },
  privacyNote: { color: COLORS.muted, textAlign: "center", fontSize: 11 },
  transcriptBox: {
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: "#fafcf9",
    gap: 7,
  },
  transcriptText: { color: COLORS.ink, fontSize: 14, lineHeight: 21 },
  divider: { height: 1, backgroundColor: COLORS.line },
  draftCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#f8faf7",
    gap: 10,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: "#eef2ed",
  },
  chipActive: { backgroundColor: COLORS.green },
  chipText: { color: COLORS.muted, fontSize: 11, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  budgetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  budgetInput: { width: 108, minHeight: 38, paddingVertical: 7 },
  warningText: { color: COLORS.amber, fontSize: 13, fontWeight: "700" },
  categoryRow: { gap: 7, marginBottom: 6 },
  categoryHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  categoryDot: { width: 9, height: 9, borderRadius: 5 },
  chart: {
    height: 132,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    paddingTop: 10,
  },
  chartItem: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 5 },
  chartAmount: { minHeight: 14, color: COLORS.muted, fontSize: 10 },
  bar: { width: 19, minHeight: 4, borderRadius: 6, backgroundColor: COLORS.green },
  chartLabel: { color: COLORS.muted, fontSize: 11 },
  segmentRow: {
    padding: 3,
    borderRadius: 12,
    flexDirection: "row",
    backgroundColor: "#f1f4ef",
  },
  segment: { flex: 1, padding: 9, borderRadius: 10, alignItems: "center" },
  segmentActive: { backgroundColor: COLORS.green },
  segmentText: { color: COLORS.muted, fontSize: 12, fontWeight: "700" },
  segmentTextActive: { color: "#fff" },
  periodNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  periodButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f1f4ef",
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  listRow: {
    minHeight: 57,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#eef1ec",
  },
  recordIcon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: COLORS.greenPale,
  },
  recordName: { color: COLORS.ink, fontSize: 14, fontWeight: "700" },
  recordAmount: { color: COLORS.ink, fontSize: 14, fontWeight: "800" },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  reminderCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#fbf6ea",
    gap: 7,
  },
  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 10,
    marginTop: 4,
    marginBottom: 10,
    paddingHorizontal: 6,
    paddingTop: 5,
    paddingBottom: Platform.OS === "android" ? 7 : 4,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    backgroundColor: "#fff",
    shadowColor: "#334a38",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 8,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  tabText: { color: COLORS.muted, fontSize: 11, fontWeight: "700" },
  navLabelActive: { color: COLORS.green },
  coachTab: {
    flex: 1,
    minWidth: 0,
    minHeight: 57,
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 1,
  },
  coachButtonWrap: {
    width: 54,
    height: 54,
    marginTop: -25,
    alignItems: "center",
    justifyContent: "center",
  },
  coachGlow: {
    position: "absolute",
    width: 82,
    height: 82,
  },
  coachButton: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 27,
    borderWidth: 4,
    borderColor: COLORS.background,
    backgroundColor: COLORS.green,
    shadowColor: "#263d2e",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 4,
  },
  coachTabLabel: { color: COLORS.green, fontSize: 10, fontWeight: "800" },
  profileCard: { alignItems: "center", paddingVertical: 24 },
  profileAvatar: {
    width: 68,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 34,
    backgroundColor: COLORS.greenPale,
  },
  profileAvatarText: { color: COLORS.green, fontSize: 30, fontWeight: "800" },
  profileName: { color: COLORS.ink, fontSize: 18, fontWeight: "800" },
  profileBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: COLORS.greenPale,
  },
  profileBadgeText: { color: COLORS.green, fontSize: 11, fontWeight: "800" },
  profileMenuCard: { gap: 10 },
  coachWelcome: { alignItems: "center", paddingVertical: 20, gap: 7 },
  voiceModePanel: {
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: COLORS.greenPale,
    gap: 12,
  },
  voiceOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.green,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceOrbListening: {
    backgroundColor: COLORS.red,
  },
  voiceOrbSpeaking: {
    backgroundColor: COLORS.greenDark,
  },
  voiceModeActions: {
    width: "100%",
    gap: 8,
  },
  chatBubble: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#f3f5f1",
    gap: 5,
  },
  chatBubbleAssistant: { backgroundColor: COLORS.greenPale },
  checkInPending: { gap: 9 },
  checkInPendingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  checkInActions: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 8,
  },
  checkInAction: { flex: 1, paddingHorizontal: 8 },
  checkInHistoryEntry: {
    gap: 4,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  textLink: { color: COLORS.green, fontSize: 14, fontWeight: "800" },
  errorBanner: {
    padding: 12,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff0ed",
  },
  errorText: { flex: 1, color: COLORS.red, fontSize: 13, lineHeight: 19 },
  successBanner: {
    padding: 11,
    borderRadius: 12,
    backgroundColor: COLORS.greenPale,
  },
  successText: { color: COLORS.greenDark, fontSize: 13, fontWeight: "700" },
});

export default App;
