// toastConfig.js
import React from 'react';
import { StyleSheet } from 'react-native';
import { BaseToast, ErrorToast } from 'react-native-toast-message';

export const toastConfig = {
  success: (props) => (
    <BaseToast
      {...props}
      style={styles.successToast}
      text1Style={styles.text}
      text2Style={styles.subtext}
      text1={`✅ ${props.text1}`}
      text2={props.text2}
    />
  ),
  error: (props) => (
    <ErrorToast
      {...props}
      style={styles.errorToast}
      text1Style={styles.text}
      text2Style={styles.subtext}
      text1={`❌ ${props.text1}`}
      text2={props.text2}
    />
  ),
  info: (props) => (
    <BaseToast
      {...props}
      style={styles.infoToast}
      text1Style={styles.text}
      text2Style={styles.subtext}
      text1={`ℹ️ ${props.text1}`}
      text2={props.text2}
    />
  ),
};

const styles = StyleSheet.create({
  successToast: {
    borderLeftColor: '#00FFCC',
    backgroundColor: '#121212',
    borderLeftWidth: 6,
    borderRadius: 10,
  },
  errorToast: {
    borderLeftColor: '#FF3B30',
    backgroundColor: '#1A1A1A',
    borderLeftWidth: 6,
    borderRadius: 10,
  },
  infoToast: {
    borderLeftColor: '#007AFF',
    backgroundColor: '#1E1E1E',
    borderLeftWidth: 6,
    borderRadius: 10,
  },
  text: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  subtext: {
    color: '#ccc',
    fontSize: 14,
  },
});
