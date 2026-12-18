#pragma once
using HDIGDRIVER=struct WebDriver*;
using HSAMPLE=struct WebSample*;
using HSTREAM=struct WebStream*;
using HPROVIDER=void*;
using HPROENUM=void*;
using HFILTER=void*;
using HPROVIDERENUM=void*;
using S32=int;
using F32=float;
using U32=unsigned;
using U8=unsigned char;
using U16=unsigned short;
using UINTa=uintptr_t;
using SINTa=intptr_t;
using MSS_MC_SPEC=int;
#define AILCALLBACK
#define AILCALL
#define AILCALLBACKPTR *
#define AILCALLPTR *
#define AILCALLBACKTYPE
#define MSSCALL
#define AILCALLBACKSTART
#define AILCALLBACKEND
#define MSS_MC_USE_SYSTEM_CONFIG 0
#define MSS_MC_HEADPHONES 1
#define MSS_MC_STEREO 2
#define MSS_MC_40_DISCRETE 4
#define MSS_MC_51_DISCRETE 6
#define MSS_MC_61_DISCRETE 7
#define MSS_MC_71_DISCRETE 8
#define MSS_MC_81_DISCRETE 9
#define MSS_MC_DOLBY_SURROUND 10
// Subset of the Miles 7 API used by the production client.
using HDRIVERSTATE=void*;
using AILFILEOPENCB=U32(*)(const char*,U32*);
using AILFILECLOSECB=void(*)(U32);
using AILFILEREADCB=U32(*)(U32,void*,U32);
using AILFILESEEKCB=S32(*)(U32,S32,U32);
using AILSAMPLECB=void(*)(HSAMPLE);
using AILSTREAMCB=void(*)(HSTREAM);
enum {AIL_NO_ERROR,AIL_IO_ERROR,AIL_CANT_READ_FILE,AIL_CANT_WRITE_FILE,AIL_DISK_FULL,AIL_FILE_NOT_FOUND,AIL_OUT_OF_MEMORY};
enum {AIL_FILE_SEEK_BEGIN,AIL_FILE_SEEK_CURRENT,AIL_FILE_SEEK_END};
enum {SMP_DONE=2,SMP_PLAYING=4,DIG_MIXER_CHANNELS=0,DIG_DS_MIX_FRAGMENT_CNT=1,DIG_F_16BITS_MASK=1,DIG_F_STEREO_MASK=2,DIG_F_MULTICHANNEL_MASK=4};
enum {AILFILETYPE_UNKNOWN,AILFILETYPE_ADPCM_WAV,AILFILETYPE_DLS,AILFILETYPE_MIDI,AILFILETYPE_MLS,
    AILFILETYPE_MPEG_L1_AUDIO,AILFILETYPE_MPEG_L2_AUDIO,AILFILETYPE_MPEG_L3_AUDIO,AILFILETYPE_OTHER_ASI_WAV,
    AILFILETYPE_OTHER_WAV,AILFILETYPE_PCM_WAV,AILFILETYPE_VOC,AILFILETYPE_XMIDI,AILFILETYPE_XMIDI_DLS,AILFILETYPE_XMIDI_MLS};
enum {ENVIRONMENT_GENERIC,ENVIRONMENT_ALLEY,ENVIRONMENT_ARENA,ENVIRONMENT_AUDITORIUM,ENVIRONMENT_BATHROOM,
    ENVIRONMENT_CARPETEDHALLWAY,ENVIRONMENT_CAVE,ENVIRONMENT_CITY,ENVIRONMENT_CONCERTHALL,ENVIRONMENT_DIZZY,
    ENVIRONMENT_DRUGGED,ENVIRONMENT_FOREST,ENVIRONMENT_HALLWAY,ENVIRONMENT_HANGAR,ENVIRONMENT_LIVINGROOM,
    ENVIRONMENT_MOUNTAINS,ENVIRONMENT_PADDEDCELL,ENVIRONMENT_PARKINGLOT,ENVIRONMENT_PLAIN,ENVIRONMENT_PSYCHOTIC,
    ENVIRONMENT_QUARRY,ENVIRONMENT_ROOM,ENVIRONMENT_SEWERPIPE,ENVIRONMENT_STONECORRIDOR,ENVIRONMENT_STONEROOM,ENVIRONMENT_UNDERWATER};
struct AILSOUNDINFO{U32 bits,block_size,channels,data_len,format,rate,samples;};
inline const char* AIL_set_redist_directory(const char* dir){return dir;}
inline const char* AIL_last_error(){return "Web Audio";}
inline void AIL_MSS_version(char* out,int n){snprintf(out,n,"Web Audio");}
inline void AIL_startup(){}
void AIL_shutdown();
void AIL_set_file_callbacks(AILFILEOPENCB,AILFILECLOSECB,AILFILESEEKCB,AILFILEREADCB);
inline int AIL_get_preference(int p){return p==DIG_MIXER_CHANNELS?48:0;}
inline void AIL_set_preference(int,int){}
HDIGDRIVER AIL_open_digital_driver(int,int,int,int);
inline void AIL_speaker_configuration(HDIGDRIVER,void*,void*,void*,int* type){*type=MSS_MC_STEREO;}
inline void AIL_digital_configuration(HDIGDRIVER,int* rate,int* format,void*){*rate=44100;*format=3;}
inline int AIL_get_timer_highest_delay(){return 0;}
inline int AIL_digital_latency(HDIGDRIVER){return 15;}
inline int AIL_digital_CPU_percent(HDIGDRIVER){return 0;}
inline int AIL_file_error(){return 0;}
inline void AIL_lock(){}
inline void AIL_unlock(){}
inline void AIL_set_3D_rolloff_factor(HDIGDRIVER,float){}
void AIL_set_room_type(HDIGDRIVER,int);
int AIL_room_type(HDIGDRIVER);
void AIL_set_listener_3D_position(HDIGDRIVER,float,float,float);
inline void AIL_set_listener_3D_velocity_vector(HDIGDRIVER,float,float,float){}
void AIL_set_listener_3D_orientation(HDIGDRIVER,float,float,float,float,float,float);
void AIL_set_sample_3D_position(HSAMPLE,float,float,float);
inline void AIL_set_sample_3D_velocity_vector(HSAMPLE,float,float,float){}
void AIL_set_sample_3D_distances(HSAMPLE,float,float,int);
void AIL_set_sample_obstruction(HSAMPLE,float);
void AIL_set_sample_occlusion(HSAMPLE,float);
int AIL_file_type(const void*,U32);
int AIL_WAV_info(const void*,AILSOUNDINFO*);
HSAMPLE AIL_allocate_sample_handle(HDIGDRIVER);
void AIL_release_sample_handle(HSAMPLE);
int AIL_active_sample_count(HDIGDRIVER);
int AIL_set_named_sample_file(HSAMPLE,const char*,const void*,U32,int);
void AIL_set_sample_loop_block(HSAMPLE,S32,S32);
void AIL_set_sample_loop_count(HSAMPLE,int);
void AIL_register_EOS_callback(HSAMPLE,AILSAMPLECB);
void AIL_start_sample(HSAMPLE);
int AIL_sample_status(HSAMPLE);
void AIL_stop_sample(HSAMPLE);
void AIL_end_sample(HSAMPLE);
int AIL_sample_position(HSAMPLE);
void AIL_set_sample_position(HSAMPLE,int);
void AIL_sample_ms_position(HSAMPLE,S32*,S32*);
void AIL_set_sample_ms_position(HSAMPLE,int);
void AIL_set_sample_playback_rate(HSAMPLE,int);
int AIL_sample_playback_rate(HSAMPLE);
void AIL_set_sample_volume_levels(HSAMPLE,float,float);
void AIL_sample_volume_levels(HSAMPLE,float*,float*);
void AIL_set_sample_reverb_levels(HSAMPLE,float,float);
void AIL_sample_reverb_levels(HSAMPLE,float*,float*);
HSTREAM AIL_open_stream(HDIGDRIVER,const char*,int);
void AIL_set_stream_loop_block(HSTREAM,int,int);
void AIL_set_stream_loop_count(HSTREAM,int);
void AIL_register_stream_callback(HSTREAM,AILSTREAMCB);
void AIL_start_stream(HSTREAM);
void AIL_close_stream(HSTREAM);
void AIL_stream_ms_position(HSTREAM,S32*,S32*);
void AIL_set_stream_ms_position(HSTREAM,int);
int AIL_stream_status(HSTREAM);
HSAMPLE AIL_stream_sample_handle(HSTREAM);
void AIL_serve();
