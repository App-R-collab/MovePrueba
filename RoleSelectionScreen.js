import React, { useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Dimensions, Image } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line } from 'react-native-svg';

const CarHero = require('./assets/Carro.png');
const { width, height } = Dimensions.get('window');
const NEON = '#00faff';
const ACCENT_PASSENGER = '#00bfff';
const ACCENT_DRIVER = '#ffa500';

const horizontalLines = Array.from({ length: 22 }, (_, i) => i);
const verticalLines = Array.from({ length: 22 }, (_, i) => i);

export default function RoleSelectionScreen() {
  const navigation = useNavigation();
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }).start();
  }, []);

  const selectRole = async (role) => {
    try { 
      await AsyncStorage.setItem('selectedRole', role); 
    } catch (e) {}
    navigation.navigate('Login');
  };

  const goAdmin = () => {
    navigation.navigate('AdminScreen');
  };

  return (
    <View style={styles.container}>
      {/* Fondo decorativo */}
      <LinearGradient
        colors={['#000', '#0b0e11', '#000']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Svg height={height} width={width} style={{ position: 'absolute' }} pointerEvents="none">
          {horizontalLines.map(i => (
            <Line key={`h-${i}`} x1="0" y1={(height / 22) * i} x2={width} y2={(height / 22) * i} stroke={`${NEON}12`} strokeWidth="1" />
          ))}
          {verticalLines.map(i => (
            <Line key={`v-${i}`} x1={(width / 22) * i} y1="0" x2={(width / 22) * i} y2={height} stroke={`${NEON}12`} strokeWidth="1" />
          ))}
        </Svg>
      </LinearGradient>

      <Animated.View
        style={[
          styles.content,
          {
            opacity: fadeAnim,
            transform: [
              {
                translateY: fadeAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }),
              },
            ],
          },
        ]}
      >
        <HeroHeader />
        <Text style={styles.header}>¿Cómo quieres usar la app?</Text>
        <RoleCard icon="🧍" title="Pasajero" desc="Solicita viajes y muévete fácilmente" accent={ACCENT_PASSENGER} onPress={() => selectRole('pasajero')} />
        <RoleCard icon="🚗" title="Conductor" desc="Ofrece viajes y gana dinero" accent={ACCENT_DRIVER} onPress={() => selectRole('conductor')} />

        {/* Botón admin extra */}
        <TouchableOpacity onPress={goAdmin} style={styles.adminBtn}>
          <Text style={styles.adminText}>Admin</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

function HeroHeader() {
  const floatAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: 1, duration: 1800, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1800, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  const translateY = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -14] });

  return (
    <View style={styles.heroWrapper} pointerEvents="none">
      <View style={styles.heroGlowOuter} />
      <LinearGradient colors={[`${NEON}99`, `${NEON}22`, `${NEON}99`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroBorder}>
        <View style={styles.heroInner}>
          <LinearGradient colors={[`${NEON}33`, 'transparent']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.heroTopGlow} />
          <Animated.View style={{ transform: [{ translateY }], minHeight: 170, width: '100%' }}>
            <Image source={CarHero} resizeMode="contain" style={styles.heroImage} />
          </Animated.View>
          <Text style={styles.logo}>MoveNet</Text>
        </View>
      </LinearGradient>
    </View>
  );
}

function RoleCard({ icon, title, desc, accent, onPress }) {
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const borderGlowAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(glowAnim, { toValue: 1, duration: 2000, useNativeDriver: false })
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(borderGlowAnim, { toValue: 1, duration: 1500, useNativeDriver: false }),
        Animated.timing(borderGlowAnim, { toValue: 0, duration: 1500, useNativeDriver: false }),
      ])
    ).start();
  }, []);

  const onPressIn = () => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 0.98, useNativeDriver: true, speed: 20, bounciness: 6 }),
      Animated.timing(glow, { toValue: 1, duration: 150, useNativeDriver: false }),
    ]).start();
  };

  const onPressOut = () => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 6 }),
      Animated.timing(glow, { toValue: 0, duration: 200, useNativeDriver: false }),
    ]).start();
  };

  const shadowOpacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.45] });
  const scanTranslate = glowAnim.interpolate({ inputRange: [0, 1], outputRange: [-60, 260] });
  const borderGlow = borderGlowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [`${accent}33`, `${accent}99`],
  });

  return (
    <TouchableOpacity activeOpacity={0.9} onPressIn={onPressIn} onPressOut={onPressOut} onPress={onPress}>
      <Animated.View style={[styles.cardWrapper, { transform: [{ scale }], shadowColor: accent, shadowOpacity }]}>
        {/* Glow animado en todo el borde */}
        <Animated.View style={{
          ...StyleSheet.absoluteFillObject,
          borderRadius: 16,
          borderWidth: 2,
          borderColor: borderGlow,
          position: 'absolute',
        }} />
        <LinearGradient colors={[`${accent}88`, `${accent}22`, `${accent}88`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cardGradientBorder}>
          <View style={styles.cardInner}>
            <LinearGradient colors={[`${accent}55`, `${accent}00`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.topAccent} pointerEvents="none" />
            <View pointerEvents="none" style={[styles.radialGlow, { backgroundColor: `${accent}22` }]} />
            
            {/* Ribbon */}
            <View style={{
              position: 'absolute', top: 10, right: 12,
              backgroundColor: accent, paddingVertical: 2, paddingHorizontal: 8,
              borderRadius: 8, opacity: 0.85
            }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#000' }}>{title}</Text>
            </View>

            {/* Scanner Light */}
            <Animated.View style={{
              position: 'absolute', top: 0, left: scanTranslate, width: 60, height: '100%',
              borderRadius: 15,
              backgroundColor: `${accent}33`,
            }} />

            {/* Patrón sutil */}
            <View style={{
              ...StyleSheet.absoluteFillObject,
              backgroundColor: `${accent}11`,
              transform: [{ rotate: '45deg' }],
              borderRadius: 15,
            }} />

            <Text style={styles.roleIcon}>{icon}</Text>
            <Text style={styles.roleTitle}>{title}</Text>
            <Text style={styles.roleDesc}>{desc}</Text>
            <LinearGradient colors={[`${accent}00`, `${accent}66`, `${accent}00`]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.bottomBeam} pointerEvents="none" />
          </View>
        </LinearGradient>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 20 },
  content: {
    backgroundColor: '#0d0f14', borderRadius: 18, borderWidth: 1, borderColor: `${NEON}22`,
    padding: 20, shadowColor: NEON, shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  heroWrapper: { marginBottom: 18 },
  heroGlowOuter: { position: 'absolute', top: -18, left: 20, right: 20, height: 22, backgroundColor: `${NEON}33`, opacity: 0.35, borderRadius: 14 },
  heroBorder: { borderRadius: 16, padding: 1.3 },
  heroInner: { backgroundColor: '#0b0d12', borderRadius: 14, overflow: 'hidden', alignItems: 'center', paddingTop: 16 },
  heroTopGlow: { height: 48, width: '100%' },
  heroImage: { width: '100%', height: 160 },
  logo: { color: NEON, fontWeight: '700', fontSize: 26, marginTop: 8 },
  header: { color: '#00faff', fontWeight: '700', fontSize: 20, marginVertical: 18 },
  cardWrapper: { marginVertical: 12, borderRadius: 16, shadowOffset: { width: 0, height: 6 }, shadowRadius: 12, elevation: 6 },
  cardGradientBorder: { borderRadius: 16, padding: 1 },
  cardInner: { backgroundColor: '#111', borderRadius: 15, padding: 16, overflow: 'hidden', justifyContent: 'center' },
  roleIcon: { fontSize: 40, textAlign: 'center', marginBottom: 8 },
  roleTitle: { fontSize: 18, fontWeight: '700', color: '#fff', textAlign: 'center' },
  roleDesc: { fontSize: 14, color: '#ccc', textAlign: 'center', marginTop: 4 },
  radialGlow: { position: 'absolute', width: 180, height: 180, borderRadius: 90, top: -60, left: -30 },
  topAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 4, borderRadius: 4 },
  bottomBeam: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, borderRadius: 2 },
  adminBtn: { marginTop: 16, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#222', borderRadius: 12, borderWidth: 1, borderColor: NEON },
  adminText: { color: NEON, fontSize: 14, fontWeight: '600' },
});
