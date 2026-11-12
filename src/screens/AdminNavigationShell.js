import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const C = {
  white: '#FFFFFF', primary: '#244C3B', muted: '#64716A', border: '#D8DED5', active: '#DCE8DE',
};

const TABS = [
  { label: 'Home', icon: '⌂' },
  { label: 'Requests', icon: '▤' },
  { label: 'Reports', icon: '⚑' },
  { label: 'Announcements', icon: '◉' },
  { label: 'Calendar', icon: '▦' },
];

export default function AdminNavigationShell({ activeTab, onNavigate, children }) {
  return (
    <View style={styles.safeArea}>
      <View style={styles.screen}>
        <View style={styles.content}>{children}</View>
        <View style={styles.bottomSafeArea}>
          <View style={styles.bottomBar}>
            {TABS.map((tab) => {
              const selected = activeTab === tab.label;
              return (
                <Pressable
                  key={tab.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${tab.label}${selected ? ', selected' : ''}`}
                  onPress={() => onNavigate(tab.label)}
                  style={[styles.tab, selected && styles.tabActive]}
                >
                  <Text style={[styles.tabIcon, selected && styles.tabSelected]}>{tab.icon}</Text>
                  <Text numberOfLines={1} style={[styles.tabLabel, selected && styles.tabSelected]}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.white },
  screen: { flex: 1, backgroundColor: '#F7F5EC' },
  content: { flex: 1 },
  bottomSafeArea: { backgroundColor: C.white, paddingBottom: Platform.OS === 'android' ? 24 : 20 },
  bottomBar: {
    minHeight: 68,
    paddingHorizontal: 5,
    paddingTop: 5,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 1 },
  tabActive: { backgroundColor: C.active },
  tabIcon: { color: C.muted, fontSize: 21, lineHeight: 25 },
  tabLabel: { color: C.muted, fontSize: 9, fontWeight: '600' },
  tabSelected: { color: C.primary, fontWeight: '700' },
});
