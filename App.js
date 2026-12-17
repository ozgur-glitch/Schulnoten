import React, { useState, useEffect } from 'react'; 
import { 
  Text, View, StyleSheet, ScrollView, TouchableOpacity, 
  TextInput, Modal, SafeAreaView, FlatList, StatusBar, Dimensions, Linking, Share, Alert,
  ActivityIndicator, Platform, ImageBackground
} from 'react-native'; 
import AsyncStorage from '@react-native-async-storage/async-storage'; 
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';

const HEADER_IMAGE = require('./header.png');
const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Speicher-Schlüssel auf v29 erhöht
const STORAGE_EVENTS_KEY = '@musterschule_events_cache_v29';
const BOOKMARKS_KEY = '@musterschule_bookmarks_v29';
const READ_KEY = '@musterschule_read_articles_v29';
const LAST_FETCH_KEY = '@musterschule_last_fetch_v29';

const PREDEFINED_SUBJECTS = {
  'Englisch': '#5C6BC0', 
  'Mathe': '#2979FF',    
  'Deutsch': '#FF5252',  
  'Geo': '#00B8D4',      
  'Bio': '#43A047',      
  'Ethik': '#FF9100',    
  'Kunst': '#AB47BC',    
  'Sport': '#EAB308',    
  'Musik': '#F06292',    
  'Medien': '#78909C',   
  'KL-Stunde': '#455A64', 
  'MGirls': '#EC407A',
}; 

const COLOR_PALETTE = [
  '#FF5252', '#FF9100', '#EAB308', '#43A047', '#00B8D4', '#2979FF', '#5C6BC0', '#AB47BC', '#F06292', '#455A64'
];

const THEMES = {
  light: {
    primary: '#2979FF',     
    secondary: '#1C2E4A',   
    background: '#F8FAFC',  
    card: '#FFFFFF',
    textMain: '#1E293B',
    textSecondary: '#64748B',
    white: '#FFFFFF',
    success: '#00C853',
    danger: '#FF1744',
    warning: '#FFAB00',
    accent: '#6366F1',
    input: '#F1F5F9',
    border: '#E2E8F0',
    todayHighlight: '#7C3AED'
  },
  dark: {
    primary: '#3B82F6',     
    secondary: '#0F172A',   
    background: '#020617',  
    card: '#1E293B',
    textMain: '#F1F5F9',
    textSecondary: '#94A3B8',
    white: '#FFFFFF',
    success: '#10B981',
    danger: '#EF4444',
    warning: '#F59E0B',
    accent: '#818CF8',
    input: '#0F172A',
    border: '#334155',
    todayHighlight: '#8B5CF6'
  }
};

let THEME = THEMES.light;

const DAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
const DAYS_FULL = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const getCurrentDayIndex = () => {
  const jsDay = new Date().getDay();
  if (jsDay === 0 || jsDay === 6) return -1;
  return jsDay - 1;
};

const getPureNumber = (gradeStr) => {
  if (!gradeStr) return 0;
  const num = parseFloat(gradeStr.toString().replace(',', '.'));
  return isNaN(num) ? 0 : num;
}; 

const getMostFrequentSymbol = (gradesList) => {
  if (!gradesList || gradesList.length === 0) return "";
  let counts = { plus: 0, minus: 0 };
  gradesList.forEach(g => {
    if (g.displayGrade?.includes('+')) counts.plus++;
    else if (g.displayGrade?.includes('-')) counts.minus++;
  });
  return counts.plus > counts.minus ? "+" : (counts.minus > counts.plus ? "-" : ""); 
}; 

const parseDate = (dateStr) => {
  if (!dateStr) return 0;
  const parts = dateStr.split('.');
  if (parts.length === 3) {
    const [day, month, year] = parts.map(Number);
    return new Date(year, month - 1, day).getTime();
  }
  const isoParts = dateStr.split('-');
  if (isoParts.length === 3) {
    const [year, month, day] = isoParts.map(Number);
    return new Date(year, month - 1, day).getTime();
  }
  return 0;
}; 

const getRawAverageForMonths = (gradesList, months) => {
  const now = Date.now();
  const limit = now - (months * 30 * 24 * 60 * 60 * 1000);
  const filtered = gradesList.filter(g => parseDate(g.date) >= limit);
  if (filtered.length === 0) return null;
  const sum = filtered.reduce((a, c) => a + getPureNumber(c.displayGrade), 0);
  return sum / filtered.length;
};

const calculateTrends = (gradesList, fullLabel = false) => {
  if (!gradesList || gradesList.length === 0) return [];
  const avg3 = getRawAverageForMonths(gradesList, 3);
  const avg6 = getRawAverageForMonths(gradesList, 6);
  const avg12 = getRawAverageForMonths(gradesList, 12);

  const calcTrend = (newVal, oldVal, label, timeSpan) => {
    if (newVal === null) return null;
    let status = "Stabil";
    let color = THEME.warning;
    if (oldVal !== null) {
        const diff = newVal - oldVal;
        if (diff < -0.1) { status = "Besser"; color = THEME.success; }
        else if (diff > 0.1) { status = "Schlechter"; color = THEME.danger; }
    }
    const limit = Date.now() - (timeSpan * 30 * 24 * 60 * 60 * 1000);
    const relevantGrades = gradesList.filter(g => parseDate(g.date) >= limit);
    const symbol = getMostFrequentSymbol(relevantGrades);
    const numericPart = newVal.toFixed(1).replace('.', ',');
    return { label, text: status, color, val: numericPart, symbol: symbol };
  };

  const l3 = fullLabel ? "3 Monate" : "3m";
  const l6 = fullLabel ? "6 Monate" : "6m";
  const l12 = fullLabel ? "12 Monate" : "12m";

  return [
    calcTrend(avg3, avg6, l3, 3),
    calcTrend(avg6, avg12, l6, 6),
    calcTrend(avg12, null, l12, 12)
  ].filter(t => t !== null);
};

export default function App() {
  const [grades, setGrades] = useState([]);
  const [timetable, setTimetable] = useState({});
  const [isLoaded, setIsLoaded] = useState(false); 
  const [isDark, setIsDark] = useState(false);
  const [selectedClass, setSelectedClass] = useState('5b');

  THEME = isDark ? THEMES.dark : THEMES.light;

  const [activeTab, setActiveTab] = useState('pattern'); 
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [selectedSubject, setSelectedSubject] = useState('Mathe');
  const [gradeInput, setGradeInput] = useState(''); 
  const [customSubject, setCustomSubject] = useState('');
  const [customSubjectColor, setCustomSubjectColor] = useState(COLOR_PALETTE[0]);
  const [dateInput, setDateInput] = useState(''); 

  // Suchfeld für Noten
  const [gradeSearchQuery, setGradeSearchQuery] = useState('');

  const [hwModalVisible, setHwModalVisible] = useState(false);
  const [subjectModalVisible, setSubjectModalVisible] = useState(false);
  const [activeSlot, setActiveSlot] = useState(null); 
  const [hwInput, setHwInput] = useState('');
  const [examDateInput, setExamDateInput] = useState('');
  const [manualSubjectName, setManualSubjectName] = useState('');
  const [manualSubjectColor, setManualSubjectColor] = useState(COLOR_PALETTE[0]);

  const [homeworkModalVisible, setHomeworkModalVisible] = useState(false);

  const [vPlanLoading, setVPlanLoading] = useState(false);
  const [vPlanEntries, setVPlanEntries] = useState([]);

  useEffect(() => {
    const load = async () => {
      try {
        const g = await AsyncStorage.getItem('grades_data');
        const t = await AsyncStorage.getItem('tt_data');
        const d = await AsyncStorage.getItem('dark_mode');
        const c = await AsyncStorage.getItem('selected_class');
        if (g) setGrades(JSON.parse(g));
        if (t) setTimetable(JSON.parse(t));
        if (d) setIsDark(JSON.parse(d));
        if (c) setSelectedClass(c);

        await checkAndAutoFetch();
      } catch (e) { console.log("Fehler beim Laden", e); }
      setIsLoaded(true);
    };
    load();
  }, []);

  const checkAndAutoFetch = async () => {
    try {
      const lastFetchTime = await AsyncStorage.getItem(LAST_FETCH_KEY);
      const now = Date.now();
      const twentyFourHours = 24 * 60 * 60 * 1000;

      if (!lastFetchTime || now - parseInt(lastFetchTime, 10) > twentyFourHours) {
        await fetchVPlanDataSilent();
        await AsyncStorage.setItem(LAST_FETCH_KEY, now.toString());
      }
    } catch (e) {
      console.log("Fehler beim automatischen Abruf:", e);
    }
  };

  const fetchVPlanDataSilent = async () => {
    try {
      const response = await fetch('https://www.musterschule.de/UNTIS/Vertretungsplan/show.php?plan=H_Schueler_heute', {
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      const htmlText = await response.text();
      const entries = [];
      const lines = htmlText.split('\n');
      let currentPlanDate = 'Aktueller Plan';

      const targetClassRaw = selectedClass.trim();
      const targetClassLower = targetClassRaw.toLowerCase();

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const dateMatch = line.match(/(\d{1,2}\.\d{1,2}\.\d{4}\s+[A-Za-zÄÖÜäöüß]+)/);
        if (dateMatch) {
          currentPlanDate = dateMatch[1];
        }

        if (line.includes('<tr')) {
          let rowContent = line;
          while (i < lines.length && !line.includes('</tr>')) {
            i++;
            if (lines[i]) rowContent += ' ' + lines[i];
          }

          const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
          let cellMatch;
          const cells = [];

          while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
            const cleanCell = cellMatch[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            cells.push(cleanCell);
          }

          if (cells.length >= 4) {
            const rowData = {
              datum: currentPlanDate,
              klasse: cells[0] || '',
              stunde: cells[1] || '',
              lehrer: cells[2] || '',
              fach: cells[3] || '',
              vertreter: cells[4] || '---',
              vFach: cells[5] || '---',
              raum: cells[6] || '---',
              notiz: cells[7] || ''
            };

            const classLower = rowData.klasse.toLowerCase();
            const isMatch = 
              classLower === targetClassLower ||
              classLower.includes(targetClassLower) ||
              classLower.replace(/\s+/g, '').includes(targetClassLower.replace(/\s+/g, '')) ||
              (targetClassLower.length >= 2 && classLower.includes(targetClassLower[0]) && classLower.includes(targetClassLower.slice(1)));

            if (targetClassRaw && isMatch) {
              entries.push(rowData);
            }
          }
        }
      }
      if (entries.length > 0) {
        setVPlanEntries(entries);
      }
    } catch (err) {
      console.log("Stiller VPlan Fetch Fehler: ", err.message);
    }
  };

  useEffect(() => {
    if (isLoaded) {
      fetchVPlanData();
    }
  }, [selectedClass, isLoaded]);

  useEffect(() => {
    if (isLoaded) {
      AsyncStorage.setItem('grades_data', JSON.stringify(grades));
    }
  }, [grades, isLoaded]);

  useEffect(() => {
    if (isLoaded) {
      AsyncStorage.setItem('tt_data', JSON.stringify(timetable));
    }
  }, [timetable, isLoaded]);

  useEffect(() => {
    if (isLoaded) {
      AsyncStorage.setItem('dark_mode', JSON.stringify(isDark));
    }
  }, [isDark, isLoaded]);

  useEffect(() => {
    if (isLoaded) {
      AsyncStorage.setItem('selected_class', selectedClass);
    }
  }, [selectedClass, isLoaded]);

  // --- HAUSAUFGABEN HELFER ---
  const getHomeworkList = () => {
    const list = [];
    Object.keys(timetable).forEach(slotKey => {
      const slot = timetable[slotKey];
      if (slot && slot.homework && slot.homework.trim() !== '') {
        const [dayIdx, hour] = slotKey.split('-').map(Number);
        list.push({
          slotKey,
          dayIdx,
          hour,
          subject: slot.name,
          color: slot.color || THEME.primary,
          homework: slot.homework,
          examDate: slot.examDate || '',
          isDone: slot.isDone || false
        });
      }
    });
    return list.sort((a, b) => a.dayIdx - b.dayIdx || a.hour - b.hour);
  };

  const toggleHomeworkDone = (slotKey) => {
    const slot = timetable[slotKey];
    if (!slot) return;
    const updatedSlot = { ...slot, isDone: !slot.isDone };
    setTimetable({
      ...timetable,
      [slotKey]: updatedSlot
    });
  };

  // --- STUNDENPLAN EXPORT ---
  const handleExportTimetableText = async () => {
    try {
      let text = "Mein Stundenplan (Musterschule):\n\n";
      DAYS_SHORT.forEach((day, dIdx) => {
        text += `=== ${DAYS_FULL[dIdx]} ===\n`;
        let hasEntries = false;
        HOURS.forEach(hour => {
          const slotKey = `${dIdx}-${hour}`;
          const slot = timetable[slotKey];
          if (slot && slot.name && slot.name !== '-') {
            hasEntries = true;
            text += `${hour}. Std: ${slot.name}${slot.homework ? ` [HA: ${slot.homework}]` : ''}${slot.examDate ? ` (Prüfung: ${slot.examDate})` : ''}\n`;
          }
        });
        if (!hasEntries) text += "Keine Fächer eingetragen\n";
        text += "\n";
      });
      await Share.share({ message: text });
    } catch (e) {
      Alert.alert("Fehler", "Stundenplan konnte nicht exportiert werden.");
    }
  };

  const fetchVPlanData = async () => {
    setVPlanLoading(true);
    try {
      const response = await fetch('https://www.musterschule.de/UNTIS/Vertretungsplan/show.php?plan=H_Schueler_heute', {
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      const htmlText = await response.text();
      const entries = [];
      const lines = htmlText.split('\n');
      let currentPlanDate = 'Aktueller Plan';

      const targetClassRaw = selectedClass.trim();
      const targetClassLower = targetClassRaw.toLowerCase();

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const dateMatch = line.match(/(\d{1,2}\.\d{1,2}\.\d{4}\s+[A-Za-zÄÖÜäöüß]+)/);
        if (dateMatch) {
          currentPlanDate = dateMatch[1];
        }

        if (line.includes('<tr')) {
          let rowContent = line;
          while (i < lines.length && !line.includes('</tr>')) {
            i++;
            if (lines[i]) rowContent += ' ' + lines[i];
          }

          const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
          let cellMatch;
          const cells = [];

          while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
            const cleanCell = cellMatch[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            cells.push(cleanCell);
          }

          if (cells.length >= 4) {
            const rowData = {
              datum: currentPlanDate,
              klasse: cells[0] || '',
              stunde: cells[1] || '',
              lehrer: cells[2] || '',
              fach: cells[3] || '',
              vertreter: cells[4] || '---',
              vFach: cells[5] || '---',
              raum: cells[6] || '---',
              notiz: cells[7] || ''
            };

            const classLower = rowData.klasse.toLowerCase();
            const isMatch = 
              classLower === targetClassLower ||
              classLower.includes(targetClassLower) ||
              classLower.replace(/\s+/g, '').includes(targetClassLower.replace(/\s+/g, '')) ||
              (targetClassLower.length >= 2 && classLower.includes(targetClassLower[0]) && classLower.includes(targetClassLower.slice(1)));

            if (targetClassRaw && isMatch) {
              entries.push(rowData);
            }
          }
        }
      }
      setVPlanEntries(entries);
    } catch (err) {
      console.log("VPlan Fetch Fehler: ", err.message);
    } finally {
      setVPlanLoading(false);
    }
  };

  const handleExportJsonFile = async () => {
    try {
      const exportPayload = { grades, timetable, selectedClass };
      const jsonString = JSON.stringify(exportPayload, null, 2);
      const fileName = `musterschule_backup_${new Date().toISOString().slice(0, 10)}.json`;

      if (Platform.OS === 'android' && FileSystem && FileSystem.StorageAccessFramework) {
        const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permissions.granted) {
          const uri = await FileSystem.StorageAccessFramework.createFileAsync(
            permissions.directoryUri,
            fileName,
            'application/json'
          );
          await FileSystem.writeAsStringAsync(uri, jsonString, {
            encoding: FileSystem.EncodingType.UTF8,
          });
          Alert.alert('Erfolg', 'Backup wurde im gewählten Ordner gespeichert!');
        }
      } else if (FileSystem && FileSystem.documentDirectory) {
        const fileUri = `${FileSystem.documentDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(fileUri, jsonString, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        Alert.alert('Erfolg', `Gespeichert unter:\n${fileUri}`);
      } else {
        Alert.alert('Fehler', 'Export wird auf diesem Gerät nicht unterstützt.');
      }
    } catch (e) {
      Alert.alert('Fehler', 'Export der JSON-Datei ist fehlgeschlagen: ' + e.message);
    }
  };

  const handleImportJsonFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', '*/*'],
        copyToCacheDirectory: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const fileUri = result.assets[0].uri;
        const fileContent = await FileSystem.readAsStringAsync(fileUri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        
        const parsed = JSON.parse(fileContent);

        if (parsed.grades || parsed.timetable) {
          if (parsed.grades) setGrades(parsed.grades);
          if (parsed.timetable) setTimetable(parsed.timetable);
          if (parsed.selectedClass) setSelectedClass(parsed.selectedClass);
          Alert.alert("Erfolg", "Backup erfolgreich aus JSON-Datei importiert!");
        } else {
          Alert.alert("Fehler", "Die ausgewählte Datei hat ein ungültiges Format.");
        }
      }
    } catch (e) {
      Alert.alert("Fehler beim Import", "Die Datei konnte nicht gelesen oder verarbeitet werden.");
    }
  };

  const formatInputDate = (text) => {
    let cleaned = text.replace(/\D/g, '');
    let formatted = cleaned;
    if (cleaned.length > 2) formatted = `${cleaned.slice(0, 2)}.${cleaned.slice(2)}`;
    if (cleaned.length > 4) formatted = `${cleaned.slice(0, 2)}.${cleaned.slice(2, 4)}.${cleaned.slice(4, 8)}`;
    return formatted;
  }; 

  const saveGrade = () => {
    if (!gradeInput || !dateInput) return;
    const isCustom = customSubject.trim() !== '';
    const finalSubjectName = isCustom ? customSubject : selectedSubject;
    const finalColor = isCustom ? customSubjectColor : PREDEFINED_SUBJECTS[selectedSubject];
    if (editingId) {
      setGrades(grades.map(g => g.id === editingId ? { ...g, subject: finalSubjectName, displayGrade: gradeInput, date: dateInput, color: finalColor } : g));
    } else {
      setGrades([{ id: Date.now().toString(), subject: finalSubjectName, displayGrade: gradeInput, date: dateInput, color: finalColor }, ...grades]);
    }
    closeModal();
  }; 

  const deleteGrade = () => {
    if (editingId) {
      Alert.alert(
        "Note löschen",
        "Möchtest du diese Note wirklich dauerhaft entfernen?",
        [
          { text: "Abbrechen", style: "cancel" },
          { 
            text: "Löschen", 
            style: "destructive", 
            onPress: () => {
              const currentEditingId = editingId;
              closeModal();
              setTimeout(() => {
                setGrades(prevGrades => prevGrades.filter(g => g.id !== currentEditingId));
              }, 100);
            } 
          }
        ]
      );
    }
  };

  const closeModal = () => { setModalVisible(false); setEditingId(null); setGradeInput(''); setCustomSubject(''); setDateInput(''); }; 

  const handleShortPress = (dIdx, hour) => {
    const slotKey = `${dIdx}-${hour}`;
    const existing = timetable[slotKey];
    setActiveSlot({dayIdx: dIdx, hour});
    setHwInput(existing?.homework || '');
    setExamDateInput(existing?.examDate || '');
    setHwModalVisible(true);
  };

  const handleLongPress = (dIdx, hour) => {
    setActiveSlot({dayIdx: dIdx, hour});
    setSubjectModalVisible(true);
  };

  const saveHwData = () => {
    const slotKey = `${activeSlot.dayIdx}-${activeSlot.hour}`;
    const current = timetable[slotKey] || { name: '-', color: '#CBD5E1' };
    setTimetable({
      ...timetable,
      [slotKey]: { ...current, homework: hwInput, examDate: examDateInput }
    });
    setHwModalVisible(false);
  };

  const saveSubjectData = (subj, color) => {
    const slotKey = `${activeSlot.dayIdx}-${activeSlot.hour}`;
    if (subj === null) {
      const newTT = {...timetable};
      delete newTT[slotKey];
      setTimetable(newTT);
    } else {
      const current = timetable[slotKey] || {};
      setTimetable({
        ...timetable,
        [slotKey]: { ...current, name: subj, color: color }
      });
    }
    setSubjectModalVisible(false);
    setManualSubjectName('');
  };

  const getSignWeight = (symbol) => {
    if (symbol === '+') return 1;
    if (symbol === '') return 2;
    if (symbol === '-') return 3;
    return 2;
  };

  const getSubjectStats = () => {
    const stats = {};
    grades.forEach(g => {
      if (!g || !g.subject) return;
      if (!stats[g.subject]) stats[g.subject] = { sum: 0, count: 0, color: g.color || '#78909C', raw: [] };
      stats[g.subject].sum += getPureNumber(g.displayGrade);
      stats[g.subject].count += 1;
      stats[g.subject].raw.push(g);
    });
    return Object.keys(stats).map(name => {
      const rawAvg = stats[name].count > 0 ? stats[name].sum / stats[name].count : 0;
      const symbol = getMostFrequentSymbol(stats[name].raw);
      return { 
        name, 
        avg: rawAvg.toFixed(1).replace('.', ','), 
        rawAvg: rawAvg, 
        symbol: symbol, 
        signWeight: getSignWeight(symbol),
        color: stats[name].color, 
        trends: calculateTrends(stats[name].raw, false) 
      };
    }).sort((a, b) => {
      if (a.rawAvg !== b.rawAvg) {
        return a.rawAvg - b.rawAvg;
      }
      return a.signWeight - b.signWeight;
    });
  };

  const getNextExams = () => {
    const exams = [];
    const todayMidnight = new Date().setHours(0,0,0,0);
    Object.values(timetable).forEach(slot => {
      if (slot && slot.examDate) {
        const time = parseDate(slot.examDate);
        if (time >= todayMidnight) {
          const subjectColor = PREDEFINED_SUBJECTS[slot.name] || slot.color || THEME.danger;
          exams.push({ name: slot.name, time, date: slot.examDate, color: subjectColor });
        }
      }
    });
    if (exams.length === 0) return [];
    
    const sortedExams = exams.sort((a, b) => a.time - b.time).slice(0, 3);
    return sortedExams.map(exam => {
      const diffDays = Math.ceil((exam.time - Date.now()) / (1000 * 60 * 60 * 24));
      return { name: exam.name, days: diffDays, date: exam.date, color: exam.color };
    });
  };

  const getHolidayCountdown = () => {
    const holidayDate = new Date(2026, 6, 6).getTime(); 
    const diff = holidayDate - Date.now();
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return days > 0 ? days : null;
  };

  const musterLinks = [
    { title: 'Musterschule Infos', desc: 'Offizielle Infoseite', url: 'https://infos.musterschule.de/', icon: '🏫' },
    { title: 'Termine & Kalender', desc: 'Schulkalender & Veranstaltungen', url: 'https://infos.musterschule.de/?page_id=394810', icon: '📅' },
    { title: 'Schulportal Hessen', desc: 'Anmeldung, Login', url: 'https://login.schulportal.hessen.de/?url=aHR0cHM6Ly9jb25uZWN0LnNjaHVscG9ydGFsLmhlc3Nlbi5kZS8=&skin=sp&i=5115', icon: '🔐' },
    { title: 'Kapiert.de', desc: 'Das dreistufige Lernportal', url: 'https://www.kapiert.de/', icon: '💡' },
    { title: 'Bärenstark Schule', desc: 'Essensbestellung Mensa', url: 'https://baerenstark-schule.de/mobil/#/login', icon: '🐻' },
  ];

  const dynamicStyles = StyleSheet.create({
    container: { backgroundColor: THEME.background },
    headerBannerContainer: { backgroundColor: THEME.secondary },
    navHeaderFixed: { backgroundColor: THEME.secondary },
    navTabText: { color: '#94A3B8' },
    navTabTextActive: { color: THEME.white },
    subHeader: { color: THEME.textSecondary },
    linkCard: { backgroundColor: THEME.card },
    linkIconContainer: { backgroundColor: isDark ? THEME.input : '#F1F5F9' },
    linkTitle: { color: THEME.textMain },
    linkDesc: { color: THEME.textSecondary },
    arrowIcon: { color: THEME.primary },
    examHeroBadgeValue: { color: THEME.danger },
    examHeroBadgeLabel: { color: THEME.danger },
    ttTitleCompact: { color: THEME.secondary },
    gridCardFull: { backgroundColor: THEME.card },
    gridRowFull: { borderBottomColor: THEME.border },
    gridRow: { borderBottomColor: THEME.border },
    gridSideHeaderCellSmall: { backgroundColor: isDark ? THEME.secondary : '#F8FAFC', borderRightColor: THEME.border },
    gridDayHeaderCellSmall: { backgroundColor: isDark ? THEME.secondary : '#F8FAFC', borderRightColor: THEME.border },
    gridDayHeaderCellActive: { backgroundColor: THEME.todayHighlight, borderRightColor: THEME.border },
    gridHeaderTextSmall: { color: isDark ? THEME.textMain : THEME.secondary },
    gridHeaderTextActive: { color: '#FFFFFF', fontWeight: '900' },
    gridSideCellSmall: { backgroundColor: isDark ? THEME.secondary : '#F8FAFC', borderRightColor: THEME.border },
    gridSideTextSmall: { color: THEME.textSecondary },
    gridCellFull: { borderRightColor: THEME.border },
    gridCellTodayEmpty: { backgroundColor: isDark ? 'rgba(139, 92, 246, 0.12)' : 'rgba(124, 58, 237, 0.06)', borderRightColor: THEME.border },
    modalContent: { backgroundColor: THEME.card },
    modalIndicator: { backgroundColor: THEME.border },
    modalTitle: { color: isDark ? THEME.textMain : THEME.secondary },
    manualSubjectSection: { backgroundColor: THEME.input },
    manualInput: { backgroundColor: THEME.card, color: THEME.textMain },
    inputSingle: { backgroundColor: THEME.input, color: THEME.textMain },
    sectionHeader: { color: isDark ? THEME.textMain : THEME.secondary },
    averageCard: { backgroundColor: THEME.card },
    averageValue: { color: THEME.primary },
    subjectStatContainer: { backgroundColor: THEME.card },
    subjectStatName: { color: THEME.textMain },
    subjectStatAvgNumber: { color: THEME.textMain },
    subjectStatSymbol: { color: THEME.textMain },
    listTitle: { color: THEME.textMain },
    gradeCard: { backgroundColor: THEME.card },
    dateText: { color: THEME.textSecondary },
    gradeContainer: { backgroundColor: THEME.input },
    gradeValueText: { color: THEME.textMain },
    compactLabel: { color: THEME.textSecondary },
    chipSmall: { backgroundColor: THEME.input },
    chipTextSmall: { color: THEME.textMain },
    compactSectionCustom: { backgroundColor: isDark ? THEME.secondary : '#F8FAFC', borderColor: THEME.border },
    manualInputCompact: { backgroundColor: THEME.card, color: THEME.textMain },
    subjectText: { color: THEME.textMain },
    vPlanCard: { backgroundColor: THEME.card, borderColor: THEME.border },
    searchWrapper: { backgroundColor: THEME.card, borderColor: THEME.border, borderWidth: 1 },
    gradeSearchInput: { color: THEME.textMain }
  });

  const nextExamsList = getNextExams();
  const todayIdx = getCurrentDayIndex();

  const coreTabs = [
    { key: 'pattern', label: 'Muster', icon: '🏫' },
    { key: 'notes', label: 'Noten', icon: '📝' },
    { key: 'stats', label: 'Statistik', icon: '📊' },
    { key: 'timetable', label: 'Plan', icon: '📅' },
    { key: 'manual', label: 'Handbuch', icon: '📖' },
    { key: 'backup', label: 'Backup', icon: '💾' },
  ];

  // Gefilterte Noten für die Noten-Suche
  const filteredGrades = [...grades]
    .sort((a, b) => parseDate(b.date) - parseDate(a.date))
    .filter(item => item.subject.toLowerCase().includes(gradeSearchQuery.toLowerCase()));

  return (
    <SafeAreaView style={[styles.container, dynamicStyles.container]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Statischer Header mit Hintergrundbild header.png (ohne zusätzliche Überschrift) */}
      <View style={[styles.headerBannerContainer, dynamicStyles.headerBannerContainer]}>
        <ImageBackground
          source={HEADER_IMAGE}
          style={styles.headerBannerImage}
          resizeMode="cover"
        />
      </View>

      {/* Navigation (zuvor direkt am oberen Rand platziert) */}
      <View style={[styles.navHeaderFixed, dynamicStyles.navHeaderFixed]}>
        {coreTabs.map(tab => (
          <TouchableOpacity 
            key={tab.key} 
            style={[styles.navTabFixed, activeTab === tab.key && styles.navTabActive]} 
            onPress={() => setActiveTab(tab.key)}
          >
            <View style={styles.iconBadgeContainer}>
              <Text style={styles.navIcon}>{tab.icon}</Text>
            </View>
            <Text 
              style={[styles.navTabText, dynamicStyles.navTabText, activeTab === tab.key && dynamicStyles.navTabTextActive]} 
              numberOfLines={1} 
              adjustsFontSizeToFit 
              minimumFontScale={0.8}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View> 

      {activeTab === 'stats' && (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.statsScrollContent}>
          <View style={styles.statsHeaderRow}>
            <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader, { marginBottom: 0 }]}>Leistungsübersicht</Text>
            <Text style={[styles.subHeader, dynamicStyles.subHeader, { marginBottom: 0, fontSize: 12 }]}>{grades.length} Noten erfasst</Text>
          </View>

          <View style={[styles.averageCardModern, dynamicStyles.averageCard]}>
            <View style={styles.averageCardTop}>
              <View>
                <Text style={styles.averageLabelModern}>Gesamtdurchschnitt</Text>
                <Text style={[styles.averageValueModern, dynamicStyles.averageValue]}>
                  {grades.length > 0 ? `${(grades.reduce((a,c) => a + getPureNumber(c.displayGrade), 0) / grades.length).toFixed(1).replace('.', ',')}${getMostFrequentSymbol(grades)}` : "—"}
                </Text>
              </View>
              <View style={styles.averageBadgeIcon}>
                <Text style={{ fontSize: 28 }}>🏆</Text>
              </View>
            </View>

            <View style={styles.trendRowModern}>
              {calculateTrends(grades, true).map((t, idx) => (
                <View key={idx} style={[styles.trendPillModern, { backgroundColor: t.color + '15', borderColor: t.color, borderWidth: 1 }]}>
                  <Text style={[styles.trendPillLabel, { color: t.color }]}>{t.label}</Text>
                  <Text style={[styles.trendPillValue, { color: t.color }]}>{t.val}{t.symbol}</Text>
                </View>
              ))}
            </View>
          </View>

          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader, { marginTop: 15 }]}>Fächer im Detail</Text>
          {getSubjectStats().map((item, idx) => {
            const raw = item.rawAvg || 3.0;
            const progressPercent = Math.max(0, Math.min(100, ((6 - raw) / 5) * 100));

            return (
              <View key={idx} style={[styles.subjectStatContainerModern, dynamicStyles.subjectStatContainer]}>
                <View style={styles.subjectStatRowModern}>
                  <View style={styles.subjectLeftPartModern}>
                      <View style={[styles.subjectDotModern, { backgroundColor: item.color }]} />
                      <View>
                        <Text style={[styles.subjectStatNameModern, dynamicStyles.subjectStatName]} numberOfLines={1}>{item.name}</Text>
                        <Text style={{ fontSize: 11, color: THEME.textSecondary, marginTop: 1 }}>Aktueller Stand</Text>
                      </View>
                  </View>
                  <View style={styles.subjectRightPartModern}>
                      <View style={[styles.subjectGradeBadgeModern, { backgroundColor: item.color + '25', borderColor: item.color, borderWidth: 2 }]}>
                        <Text style={[styles.subjectStatAvgNumberModern, { color: THEME.textMain }]}>{item.avg}{item.symbol}</Text>
                      </View>
                  </View>
                </View>

                <View style={styles.gradeBarTrack}>
                  <View style={[styles.gradeBarFill, { width: `${progressPercent}%`, backgroundColor: item.color }]} />
                </View>

                <View style={styles.subjectTrendRowModern}>
                  {item.trends && item.trends.map((t, tIdx) => (
                      <View key={tIdx} style={[styles.miniTrendBoxModern, { backgroundColor: t.color + '15', borderColor: t.color, borderWidth: 1 }]}>
                          <Text style={[styles.miniTrendLabelModern, { color: t.color }]}>{t.label}:</Text>
                          <Text style={[styles.miniTrendValModern, { color: t.color }]}>{t.val}{t.symbol}</Text>
                      </View>
                  ))}
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {activeTab === 'pattern' && (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ padding: 20 }}>
          <View style={{ backgroundColor: THEME.input, borderRadius: 14, padding: 12, marginBottom: 20 }}>
            <Text style={{ color: THEME.textSecondary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', marginBottom: 5 }}>Klasse für Vertretungsplan:</Text>
            <TextInput 
              style={{ backgroundColor: THEME.card, color: THEME.textMain, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, fontWeight: '700', fontSize: 15 }}
              value={selectedClass}
              placeholder="z.B. 5b, 6a…"
              placeholderTextColor={THEME.textSecondary}
              onChangeText={setSelectedClass}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 5, marginBottom: 15 }}>
            <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader, { marginBottom: 0, flex: 1, minWidth: 180 }]}>Aktuelle Vertretungen ({selectedClass}):</Text>
            <TouchableOpacity onPress={fetchVPlanData} style={{ backgroundColor: THEME.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, alignSelf: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>🔄 Aktualisieren</Text>
            </TouchableOpacity>
          </View>

          {vPlanLoading ? (
            <ActivityIndicator size="small" color={THEME.primary} style={{ marginVertical: 15 }} />
          ) : vPlanEntries.length === 0 ? (
            <Text style={[styles.subHeader, dynamicStyles.subHeader, { fontStyle: 'italic', marginBottom: 20 }]}>Keine aktuellen Änderungen oder Ausfälle für die Klasse {selectedClass} gelistet.</Text>
          ) : (
            vPlanEntries.map((item, index) => (
              <View key={index} style={[styles.vPlanCard, dynamicStyles.vPlanCard]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ color: THEME.primary, fontWeight: '800', fontSize: 12 }}>📅 {item.datum}</Text>
                  <Text style={{ color: THEME.textSecondary, fontSize: 12, fontWeight: '700' }}>Klasse: {item.klasse}</Text>
                </View>
                <Text style={{ color: THEME.textMain, fontWeight: '700', fontSize: 14, marginTop: 2 }}>
                  Std: {item.stunde} | Lehrer: {item.lehrer}
                </Text>
                <Text style={{ color: THEME.textSecondary, fontSize: 13, marginTop: 3 }}>
                  Fach: {item.fach} {item.vertreter !== '---' && `➔ Vertreter: ${item.vertreter}`}
                </Text>
                {item.raum !== '---' && <Text style={{ color: THEME.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 2 }}>Raum: {item.raum}</Text>}
                {item.notiz !== '' && item.notiz !== '&nbsp;' && item.notiz.trim() !== '' && (
                  <Text style={{ color: THEME.danger, fontSize: 12, fontWeight: '600', marginTop: 2 }}>Info: {item.notiz}</Text>
                )}
              </View>
            ))
          )}

          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader, { marginTop: 15 }]}>Schul-Links</Text>
          <Text style={[styles.subHeader, dynamicStyles.subHeader]}>Alle wichtigen Portale auf einen Blick.</Text>
          {musterLinks.map((link, idx) => (
            <TouchableOpacity key={idx} style={[styles.linkCard, dynamicStyles.linkCard]} onPress={() => Linking.openURL(link.url)} activeOpacity={0.7}>
              <View style={[styles.linkIconContainer, dynamicStyles.linkIconContainer]}><Text style={{ fontSize: 24 }}>{link.icon}</Text></View>
              <View style={styles.linkTextContainer}>
                <Text style={[styles.linkTitle, dynamicStyles.linkTitle]}>{link.title}</Text>
                <Text style={[styles.linkDesc, dynamicStyles.linkDesc]}>{link.desc}</Text>
              </View>
              <Text style={[styles.arrowIcon, dynamicStyles.arrowIcon]}>→</Text>
            </TouchableOpacity>
          ))}

          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader, { marginTop: 30 }]}>👨‍💻 Entwickler-Info</Text>
          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 22, color: THEME.textMain, fontSize: 13 }]}>
              <Text style={{ fontWeight: '700' }}>Entwickler:</Text> Özgür Cetin{"\n"}
              <Text style={{ fontWeight: '700' }}>E-Mail:</Text> ozgur.cetin@web.de
            </Text>
          </View>
        </ScrollView>
      )}

      {activeTab === 'manual' && (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ padding: 20 }}>
          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader]}>📖 Schnellstart & Handbuch</Text>
          <Text style={[styles.subHeader, dynamicStyles.subHeader]}>
            Neu hier? In weniger als 2 Minuten weißt du, wo alles liegt und wie du die App im Schulalltag nutzt.
          </Text>

          {/* Schnellstart für Erstnutzer */}
          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 14, borderLeftWidth: 5, borderLeftColor: THEME.success }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.success, marginBottom: 6 }]}>🚀 In 3 Schritten startklar (für Erstnutzer)</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 21, color: THEME.textMain }]}>
              <Text style={{ fontWeight: '800' }}>Schritt 1 – Klasse einstellen:</Text> Gehe auf <Text style={{ fontWeight: '700' }}>Muster</Text> und trage oben deine Klasse ein (z.B. <Text style={{ fontWeight: '700' }}>5b</Text>), damit der Vertretungsplan zu deiner Klasse passt.{'\n'}
              <Text style={{ fontWeight: '800' }}>Schritt 2 – Stundenplan füllen:</Text> Wechsle auf <Text style={{ fontWeight: '700' }}>Plan</Text> und <Text style={{ fontWeight: '700' }}>drücke lange (ca. 0,3 Sek.)</Text> auf eine Stunde, um dein Fach zu wählen.{'\n'}
              <Text style={{ fontWeight: '800' }}>Schritt 3 – Erste Note eintragen:</Text> Öffne <Text style={{ fontWeight: '700' }}>Noten</Text>, tippe oben rechts auf <Text style={{ fontWeight: '700' }}>+</Text>, wähle Fach, Note und Datum – fertig!
            </Text>
          </View>

          {/* Oben liegende Bereiche */}
          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 12 }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.primary }]}>🧭 Oben: Banner & Navigation</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 20, color: THEME.textMain }]}>
              • Ganz oben siehst du das <Text style={{ fontWeight: '700' }}>Header-Banner</Text> der App.{'\n'}
              • Direkt darunter findest du die <Text style={{ fontWeight: '700' }}>6 Hauptbereiche</Text>: <Text style={{ fontWeight: '700' }}>Muster</Text>, <Text style={{ fontWeight: '700' }}>Noten</Text>, <Text style={{ fontWeight: '700' }}>Statistik</Text>, <Text style={{ fontWeight: '700' }}>Plan</Text>, <Text style={{ fontWeight: '700' }}>Handbuch</Text> und <Text style={{ fontWeight: '700' }}>Backup</Text>.
            </Text>
          </View>

          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 12 }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.primary }]}>🏫 1. Muster & Vertretungsplan</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 20, color: THEME.textMain }]}>
              • Gib oben deine <Text style={{ fontWeight: '700' }}>Klasse</Text> (z.B. <Text style={{ fontWeight: '700' }}>5b</Text>) ein und tippe bei Bedarf auf <Text style={{ fontWeight: '700' }}>🔄 Aktualisieren</Text>, um aktuelle Vertretungen zu laden.{'\n'}
              • Darunter findest du Schnelllinks zu wichtigen Schulportalen (Infos, Termine, Schulportal, Kapiert.de, Mensa).
            </Text>
          </View>

          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 12 }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.primary }]}>📝 2. Noten eintragen, suchen & bearbeiten</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 20, color: THEME.textMain }]}>
              • <Text style={{ fontWeight: '700' }}>Neu anlegen:</Text> Tippe oben rechts auf <Text style={{ fontWeight: '700' }}>+</Text>. Du kannst ein fertiges Fach wählen oder ein eigenes Fach inklusive Farbe anlegen.{'\n'}
              • <Text style={{ fontWeight: '700' }}>Bearbeiten oder löschen:</Text> Tippe auf eine bestehende Note in der Liste, um sie zu ändern oder zu entfernen.{'\n'}
              • <Text style={{ fontWeight: '700' }}>Filtern:</Text> Tippe ins Suchfeld (z.B. „Mathe“), um nur Noten dieses Fachs zu sehen; mit <Text style={{ fontWeight: '700' }}>✕</Text> leerst du die Suche sofort.
            </Text>
          </View>

          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 12 }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.primary }]}>📊 3. Statistik & Trends verstehen</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 20, color: THEME.textMain }]}>
              • Zeigt deinen <Text style={{ fontWeight: '700' }}>Gesamtdurchschnitt</Text> und deine Entwicklung über <Text style={{ fontWeight: '700' }}>3, 6 und 12 Monate</Text>.{'\n'}
              • Jedes Fach bekommt einen eigenen Balken und eine Trend-Anzeige, damit du Stärken und Baustellen sofort erkennst.
            </Text>
          </View>

          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 12 }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.primary }]}>📅 4. Stundenplan, Hausaufgaben & Prüfungen</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 20, color: THEME.textMain }]}>
              • <Text style={{ fontWeight: '700' }}>Kurz antippen:</Text> Trägt für die gewählte Stunde eine <Text style={{ fontWeight: '700' }}>Hausaufgabe</Text> oder ein <Text style={{ fontWeight: '700' }}>Prüfungsdatum</Text> ein (erscheint als 📝 bzw. 📅 im Feld).{'\n'}
              • <Text style={{ fontWeight: '700' }}>Lang drücken:</Text> Legt das <Text style={{ fontWeight: '700' }}>Fach</Text> (oder „Slot leeren“) für diese Stunde fest.{'\n'}
              • <Text style={{ fontWeight: '700' }}>Hausaufgaben-Liste:</Text> Über den Button <Text style={{ fontWeight: '700' }}>„📚 Hausaufgaben“</Text> oben im Plan siehst du alle Aufgaben auf einen Blick und hakst erledigte einfach ab.{'\n'}
              • <Text style={{ fontWeight: '700' }}>Countdowns:</Text> Kommende Arbeiten und Ferien erscheinen automatisch als Countdown über dem Plan.
            </Text>
          </View>

          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start', marginBottom: 20 }]}>
            <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { color: THEME.primary }]}>💾 5. Design & Datensicherung (Backup)</Text>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 20, color: THEME.textMain }]}>
              • Deine Daten speichern sich automatisch auf deinem Gerät.{'\n'}
              • Unter <Text style={{ fontWeight: '700' }}>Backup</Text> kannst du zwischen <Text style={{ fontWeight: '700' }}>Light- und Dark-Mode</Text> wechseln, deinen Stundenplan als Text teilen und deine Noten + Pläne als <Text style={{ fontWeight: '700' }}>JSON-Datei</Text> exportieren oder wieder importieren (z.B. beim Handywechsel).
            </Text>
          </View>
        </ScrollView>
      )}

      {activeTab === 'backup' && (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ padding: 20 }}>
          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader]}>Erscheinungsbild</Text>
          <TouchableOpacity 
            style={[styles.saveBtn, {marginBottom: 20, backgroundColor: isDark ? THEMES.light.primary : THEMES.dark.secondary}]} 
            onPress={() => setIsDark(!isDark)}
          >
            <Text style={styles.saveBtnText}>{isDark ? 'Light Mode aktivieren' : 'Dark Mode aktivieren'}</Text>
          </TouchableOpacity>

          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader]}>Stundenplan Export</Text>
          <TouchableOpacity style={[styles.saveBtn, {backgroundColor: THEME.primary, marginBottom: 25}]} onPress={handleExportTimetableText}>
            <Text style={styles.saveBtnText}>📋 Stundenplan als Text teilen</Text>
          </TouchableOpacity>

          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader]}>Datensicherung (JSON Backup)</Text>
          <Text style={[styles.subHeader, dynamicStyles.subHeader]}>Sichere deine Noten und deinen Stundenplan als Datei oder stelle sie wieder her.</Text>
          
          <TouchableOpacity style={[styles.saveBtn, {backgroundColor: THEME.primary, marginBottom: 15}]} onPress={handleExportJsonFile}>
            <Text style={styles.saveBtnText}>💾 Backup als JSON-Datei exportieren</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.saveBtn, {backgroundColor: THEME.success, marginBottom: 30}]} onPress={handleImportJsonFile}>
            <Text style={styles.saveBtnText}>📂 Backup aus JSON-Datei importieren</Text>
          </TouchableOpacity>

          <Text style={[styles.sectionHeader, dynamicStyles.sectionHeader]}>👨‍💻 Entwickler-Info</Text>
          <View style={[styles.linkCard, dynamicStyles.linkCard, { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { lineHeight: 22, color: THEME.textMain, fontSize: 13 }]}>
              <Text style={{ fontWeight: '700' }}>Entwickler:</Text> Özgür Cetin{"\n"}
              <Text style={{ fontWeight: '700' }}>E-Mail:</Text> ozgur.cetin@web.de
            </Text>
          </View>
        </ScrollView>
      )}

      {activeTab === 'timetable' && (
        <View style={styles.ttContainer}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <TouchableOpacity 
              style={{ flex: 1, backgroundColor: THEME.primary, paddingVertical: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
              onPress={() => setHomeworkModalVisible(true)}
            >
              <Text style={{ fontSize: 14 }}>📚</Text>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Hausaufgaben ({getHomeworkList().filter(h => !h.isDone).length} offen)</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 15 }}>
            {nextExamsList.length > 0 && (
              <View style={{ flex: 1.5, gap: 6 }}>
                {nextExamsList.map((exam, idx) => (
                  <View key={idx} style={[styles.examHeroCard, { backgroundColor: exam.color, padding: 8 }]}>
                      <Text style={[styles.examHeroTitle, { color: 'rgba(255,255,255,0.9)', marginBottom: 2 }]}>{idx === 0 ? 'Nächste Arbeit' : `Arbeit ${idx + 1}`}</Text>
                      <View style={styles.examHeroContent}>
                          <Text style={[styles.examHeroSubject, { fontSize: 14 }]} numberOfLines={1}>{exam.name}</Text>
                          <View style={[styles.examHeroBadge, { minWidth: 40, paddingVertical: 2 }]}>
                              <Text style={[styles.examHeroBadgeValue, { color: exam.color, fontSize: 13 }]}>{exam.days}</Text>
                              <Text style={[styles.examHeroBadgeLabel, { color: exam.color, fontSize: 7 }]}>Tage</Text>
                          </View>
                      </View>
                  </View>
                ))}
              </View>
            )}
            
            {getHolidayCountdown() && (
              <View style={[styles.examHeroCard, { flex: 1, marginBottom: 0, backgroundColor: THEME.success, justifyContent: 'center' }]}>
                  <Text style={styles.examHeroTitle}>Ferien-Countdown</Text>
                  <View style={styles.examHeroContent}>
                      <Text style={styles.examHeroSubject} numberOfLines={1}>Ferien</Text>
                      <View style={styles.examHeroBadge}>
                          <Text style={[styles.examHeroBadgeValue, { color: THEME.success }]}>{getHolidayCountdown()}</Text>
                          <Text style={[styles.examHeroBadgeLabel, { color: THEME.success }]}>Tage</Text>
                      </View>
                  </View>
              </View>
            )}
          </View>

          {nextExamsList.length === 0 && !getHolidayCountdown() && (
             <Text style={[styles.ttTitleCompact, dynamicStyles.ttTitleCompact]}>Wochenplan</Text>
          )}

          <View style={[styles.gridCardFull, dynamicStyles.gridCardFull]}>
            <View style={[styles.gridRow, dynamicStyles.gridRow]}>
              <View style={[styles.gridSideHeaderCellSmall, dynamicStyles.gridSideHeaderCellSmall]}>
                <Text style={[styles.gridHeaderTextSmall, dynamicStyles.gridHeaderTextSmall]}>Std.</Text>
              </View>
              {DAYS_SHORT.map((day, dIdx) => {
                const isToday = dIdx === todayIdx;
                return (
                  <View 
                    key={day} 
                    style={[
                      styles.gridDayHeaderCellSmall, 
                      dynamicStyles.gridDayHeaderCellSmall,
                      isToday && dynamicStyles.gridDayHeaderCellActive
                    ]}
                  >
                    <Text style={[
                      styles.gridHeaderTextSmall, 
                      dynamicStyles.gridHeaderTextSmall,
                      isToday && dynamicStyles.gridHeaderTextActive
                    ]}>
                      {day}
                    </Text>
                  </View>
                );
              })}
            </View>
            <View style={{ flex: 1 }}>
              {HOURS.map(hour => (
                <View key={hour} style={[styles.gridRowFull, dynamicStyles.gridRowFull]}>
                  <View style={[styles.gridSideCellSmall, dynamicStyles.gridSideCellSmall]}>
                    <Text style={[styles.gridSideTextSmall, dynamicStyles.gridSideTextSmall]}>{hour}.</Text>
                  </View>
                  {DAYS_SHORT.map((day, dIdx) => {
                    const slotKey = `${dIdx}-${hour}`;
                    const subjectData = timetable[slotKey];
                    const isToday = dIdx === todayIdx;

                    return (
                      <TouchableOpacity 
                        key={dIdx} 
                        style={[
                          styles.gridCellFull, 
                          dynamicStyles.gridCellFull, 
                          subjectData && { backgroundColor: subjectData.color },
                          !subjectData && isToday && dynamicStyles.gridCellTodayEmpty
                        ]}
                        onPress={() => handleShortPress(dIdx, hour)}
                        onLongPress={() => handleLongPress(dIdx, hour)}
                        delayLongPress={300}
                      >
                        <Text style={[styles.gridCellTextSmall, subjectData && { color: '#fff' }]} adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1}>
                          {subjectData ? subjectData.name : '-'}
                        </Text>
                        <View style={styles.iconIndicatorRowSmall}>
                          {subjectData?.homework ? <Text style={styles.miniIconSmall}>📝</Text> : null}
                          {subjectData?.examDate && parseDate(subjectData.examDate) >= new Date().setHours(0,0,0,0) ? <Text style={styles.miniIconSmall}>📅</Text> : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </View>
      )}

      {activeTab === 'notes' && (
        <View style={{ flex: 1 }}>
          <View style={styles.listHeader}>
            <Text style={[styles.listTitle, dynamicStyles.listTitle]}>Deine Noten</Text>
            <TouchableOpacity style={[styles.addButton, {backgroundColor: THEME.primary}]} onPress={() => setModalVisible(true)}><Text style={styles.addButtonText}>+</Text></TouchableOpacity>
          </View>

          {/* Suchfeld für Fächer mit schnellem Lösch-Button (✕) und Abstand nach oben */}
          <View style={{ paddingHorizontal: 16, marginTop: 8, marginBottom: 12 }}>
            <View style={[styles.searchWrapper, dynamicStyles.searchWrapper]}>
              <TextInput 
                style={[styles.gradeSearchInput, dynamicStyles.gradeSearchInput]}
                placeholder="🔍 Nach Fach suchen (z.B. Mathe)…"
                placeholderTextColor={THEME.textSecondary}
                value={gradeSearchQuery}
                onChangeText={setGradeSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {gradeSearchQuery.length > 0 && (
                <TouchableOpacity 
                  onPress={() => setGradeSearchQuery('')} 
                  style={styles.clearSearchBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Text style={styles.clearSearchText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <FlatList 
            data={filteredGrades} 
            keyExtractor={(item) => item.id} 
            contentContainerStyle={styles.listContent} 
            ListEmptyComponent={
              <Text style={[styles.subHeader, dynamicStyles.subHeader, { textAlign: 'center', fontStyle: 'italic', marginTop: 20 }]}>
                Keine Noten für dieses Fach gefunden.
              </Text>
            }
            renderItem={({ item }) => (
              <View style={[styles.gradeCard, dynamicStyles.gradeCard]}>
                <View style={[styles.colorIndicator, { backgroundColor: item.color }]} />
                <TouchableOpacity style={{ flex: 1 }} onPress={() => { setEditingId(item.id); setGradeInput(item.displayGrade); setDateInput(item.date); setModalVisible(true); }}>
                  <Text style={[styles.subjectText, dynamicStyles.subjectText]}>{item.subject}</Text>
                  <Text style={[styles.dateText, dynamicStyles.dateText]}>{item.date}</Text> 
                </TouchableOpacity>
                <View style={[styles.gradeContainer, dynamicStyles.gradeContainer]}><Text style={[styles.gradeValueText, dynamicStyles.gradeValueText]}>{item.displayGrade}</Text></View>
              </View>
            )} 
          />
        </View>
      )}

      {/* Modal für Hausaufgaben-Übersicht */}
      <Modal animationType="slide" transparent={true} visible={homeworkModalVisible}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, dynamicStyles.modalContent, { maxHeight: '80%' }]}>
            <View style={[styles.modalIndicator, dynamicStyles.modalIndicator]} />
            <Text style={[styles.modalTitle, dynamicStyles.modalTitle]}>📚 Offene Hausaufgaben</Text>
            
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
              {getHomeworkList().length === 0 ? (
                <Text style={[styles.subHeader, dynamicStyles.subHeader, { textAlign: 'center', fontStyle: 'italic', marginTop: 20 }]}>
                  Keine Hausaufgaben eingetragen. Tippe im Stundenplan auf eine Stunde, um Aufgaben hinzuzufügen.
                </Text>
              ) : (
                getHomeworkList().map((item, idx) => (
                  <TouchableOpacity 
                    key={idx}
                    style={[
                      styles.linkCard, 
                      dynamicStyles.linkCard, 
                      { 
                        flexDirection: 'row', 
                        alignItems: 'center', 
                        borderLeftWidth: 6, 
                        borderLeftColor: item.color,
                        opacity: item.isDone ? 0.6 : 1,
                        marginBottom: 10,
                        padding: 12
                      }
                    ]}
                    activeOpacity={0.8}
                    onPress={() => toggleHomeworkDone(item.slotKey)}
                  >
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                        <Text style={[styles.linkTitle, dynamicStyles.linkTitle, { fontSize: 14, marginBottom: 0, textDecorationLine: item.isDone ? 'line-through' : 'none' }]}>
                          {item.subject}
                        </Text>
                        <Text style={{ fontSize: 10, color: THEME.textSecondary, marginLeft: 6, fontWeight: '700' }}>
                          ({DAYS_FULL[item.dayIdx]}, {item.hour}. Std)
                        </Text>
                      </View>
                      <Text style={[styles.linkDesc, dynamicStyles.linkDesc, { fontSize: 13, color: THEME.textMain, textDecorationLine: item.isDone ? 'line-through' : 'none' }]}>
                        {item.homework}
                      </Text>
                      {item.examDate ? (
                        <Text style={{ fontSize: 10, color: THEME.danger, marginTop: 2, fontWeight: '700' }}>
                          📅 Prüfung am: {item.examDate}
                        </Text>
                      ) : null}
                    </View>

                    <View style={[styles.checkboxContainer, { borderColor: item.isDone ? THEME.success : THEME.border, backgroundColor: item.isDone ? THEME.success : 'transparent' }]}>
                      <Text style={{ color: '#fff', fontSize: 12, fontWeight: 'bold' }}>{item.isDone ? '✓' : ''}</Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>

            <TouchableOpacity style={[styles.saveBtn, { marginTop: 10, backgroundColor: THEME.primary }]} onPress={() => setHomeworkModalVisible(false)}>
              <Text style={styles.saveBtnText}>Schließen</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal animationType="fade" transparent={true} visible={hwModalVisible}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, dynamicStyles.modalContent, { paddingBottom: 30 }]}>
            <View style={[styles.modalIndicator, dynamicStyles.modalIndicator]} />
            <Text style={[styles.modalTitle, dynamicStyles.modalTitle]}>Aufgaben & Termine</Text>
            <View style={styles.inputRow}>
              <TextInput style={[styles.inputSingle, dynamicStyles.inputSingle, {flex: 1, marginBottom: 0}]} placeholder="Hausaufgabe…" placeholderTextColor={THEME.textSecondary} value={hwInput} onChangeText={setHwInput} />
              <TouchableOpacity onPress={() => setHwInput('')} style={styles.deleteIconBtn}><Text>🗑️</Text></TouchableOpacity>
            </View>
            <View style={[styles.inputRow, {marginTop: 15}]}>
              <TextInput 
                style={[styles.inputSingle, dynamicStyles.inputSingle, {flex: 1, marginBottom: 0}]} 
                placeholder="Datum der Arbeit…" 
                placeholderTextColor={THEME.textSecondary}
                value={examDateInput} 
                onChangeText={t => setExamDateInput(formatInputDate(t))} 
              />
              <TouchableOpacity onPress={() => setExamDateInput('')} style={styles.deleteIconBtn}><Text>🗑️</Text></TouchableOpacity>
            </View>
            <TouchableOpacity style={[styles.saveBtn, {marginTop: 25, backgroundColor: THEME.primary}]} onPress={saveHwData}><Text style={styles.saveBtnText}>Speichern</Text></TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setHwModalVisible(false)}><Text style={{color: THEME.textSecondary}}>Schließen</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal animationType="slide" transparent={true} visible={subjectModalVisible}>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={[styles.modalContent, dynamicStyles.modalContent]}>
            <View style={[styles.modalIndicator, dynamicStyles.modalIndicator]} />
            <Text style={[styles.modalTitle, dynamicStyles.modalTitle]}>Fach auswählen</Text>
            <TouchableOpacity 
                style={[styles.chip, { backgroundColor: THEME.danger, width: '100%', alignItems: 'center', justifyContent: 'center' }]} 
                onPress={() => saveSubjectData(null, null)}
            >
                <Text style={{ color: '#fff', fontWeight: '800', textAlign: 'center' }}>Slot leeren</Text>
            </TouchableOpacity>
            <View style={styles.chipContainer}>
              {Object.keys(PREDEFINED_SUBJECTS).sort((a, b) => a.localeCompare(b)).map(s => (
                <TouchableOpacity key={s} style={[styles.chip, { backgroundColor: PREDEFINED_SUBJECTS[s] }]} onPress={() => saveSubjectData(s, PREDEFINED_SUBJECTS[s])}><Text style={{ color: '#fff', fontWeight: '800' }}>{s}</Text></TouchableOpacity>
              ))}
            </View>
            <View style={[styles.manualSubjectSection, dynamicStyles.manualSubjectSection]}>
              <TextInput style={[styles.manualInput, dynamicStyles.manualInput]} placeholder="Eigenes Fach…" placeholderTextColor={THEME.textSecondary} value={manualSubjectName} onChangeText={setManualSubjectName} />
              <View style={styles.paletteContainer}>
                {COLOR_PALETTE.map(c => (
                  <TouchableOpacity key={c} style={[styles.colorDot, { backgroundColor: c }, manualSubjectColor === c && {borderWidth: 3, borderColor: '#fff'}]} onPress={() => setManualSubjectColor(c)} />
                ))}
              </View>
              <TouchableOpacity style={[styles.saveBtn, {marginTop: 10, backgroundColor: THEME.primary}]} onPress={() => manualSubjectName && saveSubjectData(manualSubjectName, manualSubjectColor)}><Text style={styles.saveBtnText}>+ Hinzufügen</Text></TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setSubjectModalVisible(false)}><Text style={{color: THEME.textSecondary}}>Abbrechen</Text></TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      <Modal animationType="slide" transparent={true} visible={modalVisible}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, dynamicStyles.modalContent]}>
            <View style={[styles.modalIndicator, dynamicStyles.modalIndicator]} />
            <Text style={[styles.modalTitle, dynamicStyles.modalTitle]}>{editingId ? 'Note bearbeiten' : 'Note hinzufügen'}</Text>
            
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.compactSection}>
                <Text style={[styles.compactLabel, dynamicStyles.compactLabel]}>Fach wählen:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalChips}>
                  {Object.keys(PREDEFINED_SUBJECTS).sort((a, b) => a.localeCompare(b)).map(s => (
                    <TouchableOpacity 
                      key={s} 
                      onPress={() => {setSelectedSubject(s); setCustomSubject('');}} 
                      style={[styles.chipSmall, dynamicStyles.chipSmall, selectedSubject === s && !customSubject && { backgroundColor: PREDEFINED_SUBJECTS[s] }]}
                    >
                      <Text style={[styles.chipTextSmall, dynamicStyles.chipTextSmall, (selectedSubject === s && !customSubject) && { color: '#fff' }]}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              <View style={[styles.compactSectionCustom, dynamicStyles.compactSectionCustom]}>
                <TextInput 
                  style={[styles.manualInputCompact, dynamicStyles.manualInputCompact]} 
                  placeholder="Oder eigenes Fach…" 
                  placeholderTextColor={THEME.textSecondary}
                  value={customSubject} 
                  onChangeText={setCustomSubject} 
                />
                <View style={styles.paletteContainerCompact}>
                  {COLOR_PALETTE.map(c => (
                    <TouchableOpacity 
                      key={c} 
                      style={[styles.colorDotSmall, { backgroundColor: c }, customSubjectColor === c && styles.colorDotActive]} 
                      onPress={() => setCustomSubjectColor(c)} 
                    />
                  ))}
                </View>
              </View>

              <View style={styles.gradeInputRow}>
                <TextInput 
                  style={[styles.inputSingle, dynamicStyles.inputSingle, { flex: 1, marginBottom: 0 }]} 
                  placeholder="Note" 
                  placeholderTextColor={THEME.textSecondary}
                  value={gradeInput} 
                  keyboardType="default" 
                  onChangeText={setGradeInput} 
                />
                <TextInput 
                  style={[styles.inputSingle, dynamicStyles.inputSingle, { flex: 1.5, marginBottom: 0 }]} 
                  placeholder="Datum" 
                  placeholderTextColor={THEME.textSecondary}
                  value={dateInput} 
                  onChangeText={t => setDateInput(formatInputDate(t))} 
                />
              </View>

              <View style={styles.actionRow}>
                {editingId && (
                  <TouchableOpacity style={[styles.saveBtn, { backgroundColor: THEME.danger, flex: 1 }]} onPress={deleteGrade}>
                    <Text style={styles.saveBtnText}>Löschen</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[styles.saveBtn, { flex: 2, backgroundColor: THEME.primary }]} onPress={saveGrade}>
                  <Text style={styles.saveBtnText}>Speichern</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={styles.cancelBtn} onPress={closeModal}>
                <Text style={{color: THEME.textSecondary, fontWeight: '600'}}>Abbrechen</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
} 

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabContent: { flex: 1 },
  headerBannerContainer: {
    width: '100%',
    height: 110,
    overflow: 'hidden',
  },
  headerBannerImage: {
    width: '100%',
    height: '100%',
  },
  navHeaderFixed: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    paddingVertical: 10, 
    paddingHorizontal: 4
  },
  navTabFixed: { 
    alignItems: 'center', 
    justifyContent: 'center', 
    paddingVertical: 8, 
    paddingHorizontal: 2,
    borderRadius: 12, 
    flexDirection: 'column',
    flexShrink: 0,
    width: `${100 / 6}%`
  },
  navTabActive: { backgroundColor: 'rgba(255,255,255,0.15)' },
  iconBadgeContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navIcon: { fontSize: 18, marginBottom: 4, textAlign: 'center' },
  navTabText: { fontSize: 10, fontWeight: '700', textAlign: 'center', width: '100%' },
  subHeader: { marginBottom: 25, fontSize: 14 },
  linkCard: { borderRadius: 18, padding: 15, flexDirection: 'row', alignItems: 'center', marginBottom: 15, elevation: 2 },
  linkIconContainer: { width: 50, height: 50, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
  linkTextContainer: { flex: 1 },
  linkTitle: { fontSize: 16, fontWeight: '800', marginBottom: 2 },
  linkDesc: { fontSize: 12 },
  arrowIcon: { fontSize: 18, fontWeight: 'bold' },
  ttContainer: { flex: 1, paddingHorizontal: 12, paddingVertical: 10 },
  examHeroCard: { 
    borderRadius: 18, 
    padding: 12, 
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3
  },
  examHeroTitle: { color: 'rgba(255,255,255,0.8)', fontSize: 10, fontWeight: '800', textTransform: 'uppercase', marginBottom: 5 },
  examHeroContent: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  examHeroSubject: { color: '#fff', fontSize: 16, fontWeight: '900', flex: 1 },
  examHeroBadge: { backgroundColor: '#fff', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, alignItems: 'center', minWidth: 45 },
  examHeroBadgeValue: { fontSize: 16, fontWeight: '900' },
  examHeroBadgeLabel: { fontSize: 8, fontWeight: '700', marginTop: -2 },
  ttTitleCompact: { fontSize: 20, fontWeight: '900', marginBottom: 10, textAlign: 'center' },
  gridCardFull: { flex: 1, borderRadius: 15, overflow: 'hidden', elevation: 3, marginBottom: 10 },
  gridRowFull: { flex: 1, flexDirection: 'row', borderBottomWidth: 1 },
  gridRow: { flexDirection: 'row', borderBottomWidth: 1 },
  gridSideHeaderCellSmall: { 
    width: 35, 
    paddingVertical: 6, 
    alignItems: 'center', 
    justifyContent: 'center',
    borderRightWidth: 1 
  },
  gridDayHeaderCellSmall: { 
    flex: 1, 
    paddingVertical: 6, 
    alignItems: 'center', 
    justifyContent: 'center',
    borderRightWidth: 1 
  },
  gridHeaderTextSmall: { 
    fontWeight: '800', 
    fontSize: 11,
    textAlign: 'center'
  },
  gridSideCellSmall: { 
    width: 35, 
    alignItems: 'center', 
    justifyContent: 'center', 
    borderRightWidth: 1 
  },
  gridSideTextSmall: { fontWeight: '800', fontSize: 11 },
  gridCellFull: { flex: 1, justifyContent: 'center', alignItems: 'center', borderRightWidth: 1, padding: 1 },
  gridCellTextSmall: { fontSize: 10, fontWeight: '800', color: '#CBD5E1', textAlign: 'center' },
  iconIndicatorRowSmall: { flexDirection: 'row', gap: 2, marginTop: 2 },
  miniIconSmall: { fontSize: 11 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, maxHeight: '85%' },
  modalIndicator: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 15 },
  modalTitle: { fontSize: 18, fontWeight: '900', marginBottom: 15, textAlign: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteIconBtn: { padding: 12, backgroundColor: '#FEE2E2', borderRadius: 12 },
  manualSubjectSection: { padding: 15, borderRadius: 20, marginTop: 10 },
  manualInput: { padding: 12, borderRadius: 12, marginBottom: 15, fontWeight: '600' },
  paletteContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  colorDot: { width: 28, height: 28, borderRadius: 14 },
  chipContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginVertical: 15 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginBottom: 4 },
  inputSingle: { padding: 15, borderRadius: 12, marginBottom: 10 },
  saveBtn: { padding: 15, borderRadius: 12, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '800' },
  cancelBtn: { padding: 15, alignItems: 'center' },
  statsScrollContent: { padding: 20 },
  sectionHeader: { fontSize: 20, fontWeight: '800', marginBottom: 15 },
  statsHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  averageCardModern: { padding: 20, borderRadius: 22, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 6 },
  averageCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  averageLabelModern: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', color: '#64748B', letterSpacing: 1, marginBottom: 2 },
  averageValueModern: { fontSize: 42, fontWeight: '900' },
  averageBadgeIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(41, 121, 255, 0.1)', justifyContent: 'center', alignItems: 'center' },
  trendRowModern: { flexDirection: 'row', gap: 8, marginTop: 16 },
  trendPillModern: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, alignItems: 'center', flex: 1 },
  trendPillLabel: { fontSize: 10, fontWeight: '700', opacity: 0.9 },
  trendPillValue: { fontSize: 13, fontWeight: '900', marginTop: 1 },
  subjectStatContainerModern: { padding: 16, borderRadius: 18, marginBottom: 14, elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3 },
  subjectStatRowModern: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  subjectLeftPartModern: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 10 },
  subjectRightPartModern: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  subjectDotModern: { width: 12, height: 12, borderRadius: 6, marginRight: 12 },
  subjectStatNameModern: { fontSize: 16, fontWeight: '800' },
  subjectGradeBadgeModern: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  subjectStatAvgNumberModern: { fontSize: 17, fontWeight: '900', textAlign: 'right' }, 
  gradeBarTrack: { height: 6, backgroundColor: 'rgba(100, 116, 139, 0.12)', borderRadius: 3, marginTop: 12, overflow: 'hidden' },
  gradeBarFill: { height: '100%', borderRadius: 3 },
  subjectTrendRowModern: { flexDirection: 'row', gap: 6, marginTop: 12 },
  miniTrendBoxModern: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, gap: 4 },
  miniTrendLabelModern: { fontSize: 11, fontWeight: '700' },
  miniTrendValModern: { fontSize: 11, fontWeight: '900' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginTop: 20 },
  listTitle: { fontSize: 22, fontWeight: '800' },
  addButton: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  addButtonText: { color: '#fff', fontSize: 24 },
  listContent: { padding: 12 },
  gradeCard: { padding: 15, borderRadius: 15, flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  colorIndicator: { width: 4, height: '100%', marginRight: 15, borderRadius: 2 },
  subjectText: { fontSize: 16, fontWeight: '700' },
  dateText: { fontSize: 12 },
  gradeContainer: { padding: 10, borderRadius: 10 },
  gradeValueText: { fontWeight: '800' },
  compactSection: { marginBottom: 12 },
  compactLabel: { fontSize: 12, fontWeight: '700', marginBottom: 8, marginLeft: 5 },
  horizontalChips: { paddingBottom: 5 },
  chipSmall: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, marginRight: 8 },
  chipTextSmall: { fontSize: 13, fontWeight: '700' },
  compactSectionCustom: { padding: 12, borderRadius: 15, marginBottom: 15, borderStyle: 'dashed', borderWidth: 1 },
  manualInputCompact: { padding: 10, borderRadius: 10, fontSize: 14, fontWeight: '600', marginBottom: 10 },
  paletteContainerCompact: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 5 },
  colorDotSmall: { width: 22, height: 22, borderRadius: 11 },
  colorDotActive: { borderWidth: 2, borderColor: '#fff', scaleX: 1.2, scaleY: 1.2 },
  gradeInputRow: { flexDirection: 'row', gap: 10, marginBottom: 15 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 5 },
  vPlanCard: { padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  checkboxContainer: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  gradeSearchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
  },
  clearSearchBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(148, 163, 184, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  clearSearchText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
  }
});
