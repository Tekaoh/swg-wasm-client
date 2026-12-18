    std::string name=m_vertexShader->getFilename();
    for(char &c:name)c=c=='\\'?'/':tolower(static_cast<unsigned char>(c));
    const std::string path="/vs/"+name+".bin";
    FILE* file=fopen(path.c_str(),"rb");
    if(!file){fprintf(stderr,"No vertex program %s\n",name.c_str());return nullptr;}
    fseek(file,0,SEEK_END);
    const auto len=ftell(file);
    rewind(file);
    std::vector<DWORD> code(len/4);
    if(len<8 || len%4 || fread(code.data(),1,len,file)!=len){fclose(file);return nullptr;}
    fclose(file);
    // Texture coordinate sets are bound by material, while the shader bundle
    // uses one input per tag. Change DCL semantics without altering registers.
    if(m_textureCoordinateSetTags){
        for(size_t n=1;n<code.size();){
            DWORD op=code[n]&0xffff;
            if(op==0xffff)break;
            if(op==0xfffe){n+=1+((code[n]>>16)&0x7fff);continue;}
            if(op==31 && n+2<code.size() && (code[n+1]&31)==5){
                unsigned index=(code[n+1]>>16)&15;
                if(index<m_textureCoordinateSetTags->size() && index<8)
                    code[n+1]=(code[n+1]&~0x000f0000UL)|(((textureCoordinateSetKey>>(index*3))&7)<<16);
            }
            n+=1+((code[n]>>24)&15);
        }
    }
    IDirect3DVertexShader9 *vs=nullptr;
    if(FAILED(Direct3d9::getDevice()->CreateVertexShader(code.data(),&vs)))
        fprintf(stderr,"Vertex program creation failed for %s\n",name.c_str());
    return vs;
