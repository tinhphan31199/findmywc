import { Component, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Updates from "expo-updates";
import { colors, fonts } from "../theme";
import { reportClientError } from "../services/clientErrors";
import { ArtButton } from "./ArtButton";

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

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    if (__DEV__) console.log("[ErrorBoundary]", error);
    reportClientError("react_error_boundary", error, {
      componentStack: info.componentStack ?? "",
    });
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
          <ArtButton
            art="errorRetry"
            onPress={() => this.setState({ error: null })}
            accessibilityLabel="Thử lại"
            style={styles.btnGap}
          />
          <ArtButton
            art="errorRestart"
            onPress={this.restart}
            accessibilityLabel="Khởi động lại ứng dụng"
          />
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
  // Bù khoảng hở do padding trong suốt của ảnh nút để 2 nút vẫn cách đều.
  btnGap: { marginBottom: -6 },
});
