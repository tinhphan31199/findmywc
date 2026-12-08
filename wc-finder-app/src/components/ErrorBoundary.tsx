import { Component, type ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Updates from "expo-updates";
import { reportError } from "../services/sentry";
import { colors, fonts } from "../theme";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    reportError(error);
    if (__DEV__) console.log("[ErrorBoundary]", error);
  }

  // Nút khởi động lại: reload cả app (tránh loop crash khi render lại
  // cây lỗi cũ bằng "Thử lại").
  private restart = async () => {
    try {
      if (!__DEV__ && Updates.isEnabled) {
        await Updates.reloadAsync();
        return;
      }
    } catch {
      // fallthrough: reload không được thì reset state như cũ
    }
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <View style={styles.root}>
          <Text style={styles.title}>Ứng dụng gặp lỗi</Text>
          <Text style={styles.body}>Khởi động lại để tiếp tục tìm WC gần bạn.</Text>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => this.setState({ error: null })}
            activeOpacity={0.85}
          >
            <Text style={styles.btnText}>Thử lại</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.btnGhost]}
            onPress={this.restart}
            activeOpacity={0.85}
            accessibilityLabel="Khởi động lại ứng dụng"
          >
            <Text style={[styles.btnText, styles.btnGhostText]}>
              Khởi động lại app
            </Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  title: { fontFamily: fonts.extraBold, fontSize: 18, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.body, textAlign: "center" },
  btn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: "center",
  },
  btnText: { color: colors.surface, fontFamily: fonts.bold },
  btnGhost: { backgroundColor: colors.accentSoft, marginTop: 4 },
  btnGhostText: { color: colors.primaryDark },
});
